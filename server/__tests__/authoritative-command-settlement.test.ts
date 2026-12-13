import { describe, expect, it, vi } from 'vitest'
import type { ActionDefinition } from '../../shared/contract/types'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { setWorkersAtHome } from '../../shared/domain/player'
import { GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

describe('authoritative command settlement', () => {
  it('shares detached command data with undo while preserving its stored representation', () => {
    const session = createWorkSession({ seed: 19, options: { playerCount: 2 } })
    session.state.players[0]!.cardStates.A075_LumberMill = {
      extraData: {
        nested: JSON.parse('{"__proto__":{"marker":true}}'),
        missing: undefined,
        list: [undefined, -0, NaN, Infinity],
      },
    }
    const before = JSON.parse(JSON.stringify(session.state))
    const checkpoint = vi.spyOn(session, 'createCommandCheckpoint')
    try {
      expect(session.takeAction(0, 'forest').ok).toBe(true)
      const captured = checkpoint.mock.results[0]!
      if (captured.type !== 'return') throw new Error('Expected a command checkpoint')
      const entry = captured.value
      const history = session.createSessionPrivateCursor().history[0]!
      expect(history.engineStackCursor).toBe(entry.engineStackCursor)
      expect(history.state.players[0]!.resources).toBe(entry.state.players[0]!.resources)
      expect(history.state.players[0]!.resources).not.toBe(session.state.players[0]!.resources)
      expect(structuredClone(history.state)).toStrictEqual(before)
      expect(Object.hasOwn(entry.state.players[0]!.cardStates.A075_LumberMill!.extraData!, 'missing')).toBe(true)
      expect(entry.state.actionSpaces.find(space => space.id === 'forest')!.execute).toBeTypeOf('function')
      expect(session.undoAction().ok).toBe(true)
      expect(session.state.players[0]!.resources).toEqual(before.players[0].resources)
      session.state.players[0]!.resources.wood += 1
      expect(history.state.players[0]!.resources).toEqual(before.players[0].resources)
    } finally {
      checkpoint.mockRestore()
      session.dispose()
    }
  })

  it('publishes an observation when its mandatory host completes in the same command', () => {
    const session = new GameSession(19)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.players[0]!.minorPlayed.push('__TEST_protected_unlocker_card__')
    state.players[0]!.resources.grain = 0
    setWorkersAtHome(state, state.players[0]!, 2)
    session.loadState(state)

    const spaceAction: ActionDefinition = {
      id: 'forest',
      nameKey: 'actions.forest.name',
      descriptionKey: 'actions.forest.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({
        type: 'flow',
        flow: { type: 'leaf', actionId: 'receive' },
      }),
    }
    const host: ActionDefinition = {
      ...spaceAction,
      id: 'receive',
      canBeExecutedByPlayer: (_state, player) => player.resources.grain > 0,
      execute: ({ player }) => {
        player.resources.wood += 1
        return { type: 'ok' }
      },
    }
    const unlocker: ActionDefinition = {
      id: '__TEST_protected_unlocker__',
      nameKey: 'actions.forest.name',
      descriptionKey: 'actions.forest.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: ({ state: executionState, player, reportProtectedObservation }) => {
        reportProtectedObservation?.({
          kind: 'random',
          recipientPlayerIds: executionState.players.map((entry) => entry.id),
        })
        player.resources.grain += 1
        return { type: 'ok' }
      },
    }
    const registry = (session as unknown as {
      registry: { register: (entry: ActionDefinition) => void }
    }).registry
    registry.register(spaceAction)
    registry.register(host)
    registry.register(unlocker)
    session.withCtx(() => {
      const cards = requireActiveCardRegistry('protected observation settlement test')
      cards.registerListener({
        id: '__TEST_protected_unlocker_is_doable__',
        cardIds: ['__TEST_protected_unlocker_card__'],
        actions: [host.id],
        phases: ['isDoable'],
        handler: (context) => context.actionContext?.skipBeforeTriggers === true
          ? undefined
          : { doable: true },
      })
      cards.registerListener({
        id: '__TEST_protected_unlocker_before__',
        cardIds: ['__TEST_protected_unlocker_card__'],
        actions: [host.id],
        phases: ['before'],
        handler: () => ({
          flow: { type: 'leaf', actionId: unlocker.id, optional: true },
        }),
      })
    })

    let response = session.takeAction(0, spaceAction.id)
    if (response.interaction.stateId !== 'wait') throw new Error('expected unlocker choice')
    const accept = response.interaction.request.options.find((option) => option.value !== '__skip__')
    response = session.resolveChoice(0, accept!.value)

    expect(response.ok).toBe(true)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, wood: 1 })
  })

  it('restores the complete command entry checkpoint when execution throws', () => {
    const session = new GameSession(19)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    setWorkersAtHome(state, state.players[0]!, 2)

    const action: ActionDefinition = {
      id: 'forest',
      nameKey: 'actions.forest.name',
      descriptionKey: 'actions.forest.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: ({ player, state: executionState }) => {
        player.resources.wood += 4
        executionState.rngTick = (executionState.rngTick ?? 0) + 1
        if (executionState === session.state) throw new Error('test command failure')
        return { type: 'ok' }
      },
    }
    ;(session as unknown as { registry: { register: (entry: ActionDefinition) => void } })
      .registry.register(action)
    session.loadState(state)
    const before = JSON.parse(JSON.stringify(session.state))

    expect(() => session.takeAction(0, action.id)).toThrow('test command failure')
    expect(JSON.parse(JSON.stringify(session.state))).toEqual(before)
    expect(session.getEngineStack().depth()).toBe(0)
    expect(session.getState()).toMatchObject({ historyLength: 0, hasActionStartSnapshot: false })
  })
})
