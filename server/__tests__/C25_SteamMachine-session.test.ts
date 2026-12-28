import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { createWorkSession } from './_helpers/session-fixtures'

import { describe, expect, it, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GameSession } from '../game/authoritative-session'
import { setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { hasPendingExtraTurn } from '../../shared/cards/card-effects'
import type { ActionChoiceOption } from '../../shared/contract/types'
import type { SessionResponse } from '../../shared/session/session-core'
import '../../shared/cards/C/C025_SteamMachine'
import '../../shared/cards/A/A092_AdoptiveParents'
import assert from 'node:assert/strict'
import * as audit32Baking from './_helpers/audit/ae-negative-32-baking'

const CARD_ID = 'C025_SteamMachine'
const A92 = 'A092_AdoptiveParents'

const setup = (opts: {
  extraTurnNewborns?: number
  food?: number
  opponentWorkers?: number
} = {}) => {
  const session = createWorkSession({ seed: 42 })
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1
  state.roundPhase = 'work'

  const player = state.players[0]!
  const extraTurnNewborns = opts.extraTurnNewborns ?? 0
  setActiveWorkerCount(player, Math.max(2, extraTurnNewborns + 1))
  setWorkersAtHome(state, player, 1)
  player.minorPlayed.push(CARD_ID)
  player.improvements.push('Major_Fireplace1')
  player.resources = { ...player.resources, grain: 1, food: opts.food ?? 0 }
  if (extraTurnNewborns > 0) {
    player.occupationPlayed.push(A92)
    const parkedIds = new Set(
      state.actionSpaces.flatMap((space) =>
        space.takenBy
          .filter((worker) => worker.playerId === player.id)
          .map((worker) => worker.workerId),
      ),
    )
    for (const worker of player.workers) worker.isNewborn = parkedIds.has(worker.id)
  }
  player.minorHand = ['__test_placeholder__']
  player.occupationHand = ['__test_placeholder__']

  const opponent = state.players[1]!
  const opponentWorkers = opts.opponentWorkers ?? 1
  setActiveWorkerCount(opponent, opponentWorkers)
  setWorkersAtHome(state, opponent, opponentWorkers)
  opponent.minorHand = ['__test_placeholder__']
  opponent.occupationHand = ['__test_placeholder__']

  const forest = state.actionSpaces.find((space) => space.id === 'forest')
  if (forest) forest.resources.wood = 1

  session.loadState(state)
  return session
}

const takeForest = (session: GameSession) => {
  const resp = session.takeAction(0, 'forest')
  expect(resp.ok).toBe(true)
  return resp
}

const bake = (session: GameSession, prompt: SessionResponse): SessionResponse => {
  if (prompt.interaction.stateId !== 'wait') throw new Error('expected the Steam Machine prompt')
  const accept = prompt.interaction.request.options?.find((option: ActionChoiceOption) => option.value !== '__skip__')
  expect(accept).toBeDefined()
  let resp = session.resolveChoice(0, accept!.value)
  if (resp.interaction.stateId === 'wait' && resp.interaction.promptKey === 'ui.interactionBakeBreadChoice') {
    resp = session.resolveChoice(0, 'Major_Fireplace1')
  }
  expect(resp.ok, resp.error).toBe(true)
  return resp
}

const reqKind = (resp: SessionResponse): string | undefined =>
  resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : undefined

const placeableSpaces = (session: GameSession) =>
  session
    .getState()
    .state.actionSpaces.filter(
      (space) =>
        space.id !== '__test-worker-sink__' &&
        (!space.takenBy || space.takenBy.length === 0) &&
        (space.roundAvailable ?? 1) <= session.getState().state.round,
    )
    .map((space) => space.id)

const drainConfirms = (session: GameSession, start: SessionResponse): SessionResponse => {
  let resp = start
  let guard = 0
  while ((reqKind(resp) === 'confirm-next-player' || reqKind(resp) === 'confirm-player-switch') && guard++ < 8) {
    const owner =
      resp.interaction.stateId === 'wait'
        ? resp.interaction.playerIndex
        : session.getState().state.currentPlayerIndex
    resp = session.resolveChoice(owner, 'confirm')
  }
  return resp
}

const c25ConsumeEvents = (resp: SessionResponse) =>
  resp.state.events.filter(
    (event) =>
      event.type === 'card.triggered' &&
      event.sourceCardId === CARD_ID &&
      !('triggerActionId' in event),
  )

describe('C025_SteamMachine session', () => {
  it('can skip the optional bake after the last worker uses an accumulation space', () => {
    const session = setup()

    let resp = takeForest(session)

    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.options?.map((option: ActionChoiceOption) => option.value)).toContain('__skip__')
    resp = session.resolveChoice(0, '__skip__')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.grain).toBe(1)
    expect(resp.state.players[0]!.resources.food).toBe(0)
  })

  it('accepting the optional bake must bake at least one grain', () => {
    const session = setup()

    let resp = takeForest(session)

    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const accept = resp.interaction.request.options?.find((option: ActionChoiceOption) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    resp = session.resolveChoice(0, accept!.value)

    expect(resp.ok).toBe(true)
    if (resp.interaction.stateId === 'wait' && resp.interaction.promptKey === 'ui.interactionBakeBreadChoice') {
      expect(resp.interaction.request.options?.map((option) => option.value)).not.toContain('cancel')
      resp = session.resolveChoice(0, 'Major_Fireplace1')
    }

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.grain).toBe(0)
    expect(resp.state.players[0]!.resources.food).toBe(2)
  })

  it('skipping Bake Bread keeps a pending extra turn', () => {
    const session = setup({ extraTurnNewborns: 1, food: 1 })
    const before = session.getState()
    expect(session.withCtx(() => hasPendingExtraTurn(before.state, before.state.players[0]!))).toBe(true)

    let resp = takeForest(session)
    expect(resp.interaction.stateId).toBe('wait')
    resp = session.resolveChoice(0, '__skip__')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!._extraTurnConsumedCountsByCard).toBeUndefined()
    expect(session.withCtx(() => hasPendingExtraTurn(resp.state, resp.state.players[0]!))).toBe(true)
    expect(c25ConsumeEvents(resp)).toEqual([])
    expect(resp.state.players[0]!.resources).toMatchObject({ grain: 1, food: 1 })
  })

  it('accepting Bake Bread resolves the bake before consuming the pending extra turn', () => {
    const session = setup({ extraTurnNewborns: 1, food: 1 })

    let resp = takeForest(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const accept = resp.interaction.request.options?.find((option: ActionChoiceOption) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    resp = session.resolveChoice(0, accept!.value)
    if (resp.interaction.stateId === 'wait' && resp.interaction.promptKey === 'ui.interactionBakeBreadChoice') {
      resp = session.resolveChoice(0, 'Major_Fireplace1')
    }

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.grain).toBe(0)
    expect(resp.state.players[0]!.resources.food).toBe(3)
    expect(resp.state.players[0]!._extraTurnConsumedCountsByCard).toEqual({ [A92]: 1 })
    expect(session.withCtx(() => hasPendingExtraTurn(resp.state, resp.state.players[0]!))).toBe(false)
    expect(c25ConsumeEvents(resp)).toHaveLength(1)
  })

  it('accepting Bake Bread consumes all pending extra turns when multiple opportunities remain', () => {
    const session = setup({ extraTurnNewborns: 2, food: 2 })

    let resp = takeForest(session)
    expect(resp.interaction.stateId).toBe('wait')
    resp = bake(session, resp)

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!._extraTurnConsumedCountsByCard).toEqual({ [A92]: 2 })
    expect(session.withCtx(() => hasPendingExtraTurn(resp.state, resp.state.players[0]!))).toBe(false)
    expect(c25ConsumeEvents(resp)).toHaveLength(1)
  })

  it('does not consume or emit when the extra turn is unaffordable', () => {
    const session = setup({ extraTurnNewborns: 1, food: 0 })
    const before = session.getState()
    expect(session.withCtx(() => hasPendingExtraTurn(before.state, before.state.players[0]!))).toBe(false)

    let resp = takeForest(session)
    expect(resp.interaction.stateId).toBe('wait')
    resp = session.resolveChoice(0, '__skip__')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!._extraTurnConsumedCountsByCard).toBeUndefined()
    expect(c25ConsumeEvents(resp)).toEqual([])
  })

  it('prevents the later extra-turn prompt after the opponent finishes', () => {
    const session = setup({ extraTurnNewborns: 1, food: 1 })

    let resp = bake(session, takeForest(session))
    drainConfirms(session, resp)
    expect(session.getState().state.currentPlayerIndex).toBe(1)

    resp = session.takeAction(1, placeableSpaces(session)[0]!)
    expect(resp.ok).toBe(true)
    resp = drainConfirms(session, resp)

    expect(reqKind(resp)).not.toBe('choice')
    for (let step = 0; step < 6 && resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'select-trigger'; step++) {
      expect(resp.interaction.request.options.filter(option => !option.disabled && option.value !== '__pass__')
        .map(option => option.labelKey)).toEqual(['actions.exchange.name'])
      resp = drainConfirms(session, session.resolveChoice(resp.interaction.playerIndex, '__pass__'))
      expect(resp.ok, resp.error).toBe(true)
    }
    expect(resp.state.round, JSON.stringify(resp.interaction)).toBe(2)
  })

  it('does not reference A92-specific code in the C25 implementation', () => {
    const source = readFileSync(join(process.cwd(), 'shared/cards/C/C025_SteamMachine.ts'), 'utf8')

    expect(source).not.toMatch(/A92|Adoptive|adoptive|hasAdoptive|cardStates/)
  })
})

describe('C025 Steam Machine parity', () => {
  const CARD_ID = 'C025_SteamMachine'

  const setup = ({
    played = true,
    lastPerson = true,
    grain = 1,
  }: {
    played?: boolean
    lastPerson?: boolean
    grain?: number
  } = {}) => {
    const session = new GameSession(25, undefined, { playerCount: 2 })
    const state = session.getState().state
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.round = 5
    state.roundPhase = 'work'
    state.actionSpaces.forEach((space) => { space.takenBy = [] })

    const player = state.players[0]!
    setActiveWorkerCount(player, 2)
    setWorkersAtHome(state, player, lastPerson ? 1 : 2)
    player.resources = {
      ...player.resources,
      wood: played ? 0 : 2, food: 0, grain,
    }
    player.minorHand = played ? ['__test_placeholder__'] : [CARD_ID]
    player.minorPlayed = played ? [CARD_ID] : []
    player.improvements = played ? ['Major_Fireplace1'] : []

    const forest = state.actionSpaces.find((space) => space.id === 'forest')
    if (!forest) throw new Error('forest missing')
    forest.resources.wood = 1

    session.loadState(state)
    return session
  }

  it('C025 S4: an accumulation action with another regular person at home does not trigger', () => {
    const response = setup({ lastPerson: false }).takeAction(0, 'forest')

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait'
      ? response.interaction.sourceCard
      : undefined).not.toBe(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 0, wood: 1 })
  })

  it('C025 S5: the last person on a non-accumulation action space does not trigger', () => {
    const response = setup().takeAction(0, 'day-laborer')

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait'
      ? response.interaction.sourceCard
      : undefined).not.toBe(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 2 })
  })
})

describe('ae-negative-32-baking', () => {
  const { sessions, save, choose, pendingCard, trigger, finish, action, buy, accept, baker, bake, last } = audit32Baking
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()));
  it('C025 N1 actual two wood purchase has no immediate food and a real last accumulation placement can bake one grain', () => { const s = baker('C025_SteamMachine', false), bought = finish(s, buy(s, 'C025_SteamMachine')); assert.equal(bought.state.players[0]!.resources.wood, 0); assert.equal(bought.state.players[0]!.resources.food, 100); const t = baker('C025_SteamMachine'), steps = last(t), r = bake(t, steps.p, 'C025_SteamMachine'); assert.deepEqual([r.state.players[0]!.resources.grain, r.state.players[0]!.resources.food], [1, 102]); save('C025-N1', { bought, steps, r }); });
  it('C025 N2 first accumulation with another worker at home and last nonaccumulation do not offer baking while a last accumulation may decline', () => { const s = baker('C025_SteamMachine'), first = action(s, 0, 'reed-bank'); assert.equal(pendingCard(first, 'C025_SteamMachine'), false); assert.equal(first.state.players[0]!.resources.food, 100); action(s, 1, 'forest'); const no = action(s, 0, 'grain-seeds'); assert.equal(no.state.players[0]!.resources.food, 100); assert.equal(no.state.players[0]!.resources.grain, 2); const t = baker('C025_SteamMachine'), steps = last(t), p = trigger(t, steps.p, 'C025_SteamMachine'), decline = finish(t, choose(t, p, o => o.value === '__skip__')); assert.deepEqual([decline.state.players[0]!.resources.grain, decline.state.players[0]!.resources.food], [2, 100]); save('C025-N2', { first, no, steps, p, decline }); });
  it('C025 N3 a held card no grain and no oven cannot bake after the last wood accumulation', () => { const rows = []; for (const [played, grain, oven] of [[false, 1, true], [true, 0, true], [true, 1, false]] as const) {
      const s = baker('C025_SteamMachine', played, grain, oven), steps = last(s, 'reed-bank', 'forest'), p = pendingCard(steps.p, 'C025_SteamMachine') ? accept(s, steps.p, 'C025_SteamMachine') : steps.p, r = finish(s, p);
      assert.deepEqual([r.state.players[0]!.resources.grain, r.state.players[0]!.resources.food], [grain, 100]);
      rows.push({ steps, r });
  } save('C025-N3', rows); });
})
