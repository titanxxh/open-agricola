import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyResources } from '../../shared/contract/state-constants'
import type { ActionFlow } from '../../shared/contract/types'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter'
import { createTestDatabase } from './_helpers/postgres'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { createWorkSession, forkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { order } from './_helpers/audit/ae-negative-33-native'

const card = '__TEST_handoff__'
const deck = ['A119_FirewoodCollector', 'A131_CraftTeacher']
const pay: ActionFlow = { type: 'leaf', actionId: 'pay', params: { food: 2 } }
const draw: ActionFlow = {
  type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: card,
  actionContext: { cardType: 'occupation', count: 1 },
}
const wood = (targetPlayerId: string): ActionFlow =>
  ({ type: 'leaf', actionId: 'gain', optional: true, targetPlayerId, params: { wood: 1 } })

const sessions: GameSession[] = []
afterEach(() => {
  for (const session of sessions.splice(0)) session.dispose()
})

function withBefore(session: GameSession, children: ActionFlow[]) {
  sessions.push(session)
  return loadTestCardImpls(session, {
    [card]: { listeners: [{
      id: card, cardIds: [card], mandatory: true, phases: ['before'], actionSpaces: ['lessons-4'],
      handler: () => ({ sourceCard: card, flow: { type: 'seq', children } }),
    }] },
  })
}

function setup(children: ActionFlow[], food = 2) {
  return withBefore(createWorkSession({
    seed: 4233, options: { playerCount: 4 },
    configure(state) {
      state.round = 8
      state.roundActionOrder = [...order]
      state.currentPlayerIndex = 3
      for (const player of state.players) player.resources = { ...emptyResources }
      const actor = state.players[3]!
      actor.resources.food = food
      actor.minorPlayed = [card]
      actor.occupationPlayed = ['A134_FullFarmer', 'A121_ClayPuncher']
      actor.occupationHand = ['E167_DairyCrier', 'A158_CulinaryArtist']
      state.ordinaryCardDecks.occupation = [...deck]
    },
  }), children)
}

function takeWood(session: GameSession, offered: SessionResponse) {
  const option = getChoiceOptions(offered).find(entry => !entry.disabled && entry.value !== '__skip__')
  assert.ok(option && offered.interaction.stateId === 'wait')
  return session.resolveChoice(offered.interaction.playerIndex, option.value)
}

function expectRestored(session: GameSession, response: SessionResponse, space = 'lessons-4') {
  expect(response).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
  expect(response.state.players.slice(0, 3).map(player => player.resources)).toEqual(Array(3).fill(emptyResources))
  expect(response.state.actionSpaces.find(entry => entry.id === space)!.takenBy).toEqual([])
  expect(response.state.ordinaryCardDecks.occupation).toEqual(deck)
  expect(response.privateEvents ?? []).toEqual([])
  expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  expect(session.getActionAvailability(3)[space]).toBe(false)
  expect(session.takeAction(3, 'forest').ok).toBe(true)
}

describe('mandatory continuation handoffs', () => {
  it.each([false, true])('restores the first handoff after the last answer fails (buffered draw %s)', withDraw => {
    const children = [wood('p1'), wood('p2'), ...(withDraw ? [draw] : []), pay, wood('p3')]
    const session = setup(children)
    session.takeAction(3, 'lessons-4')
    expect(takeWood(session, confirmPlayerSwitch(session)).ok).toBe(true)
    const offered = confirmPlayerSwitch(session)
    const first = takeWood(session, offered)
    expect(first).toMatchObject({
      ok: false, error: withDraw ? 'protectedObservationRejected' : 'commandRejected',
      interaction: { playerIndex: 1 },
    })
    expect(first.state.ordinaryCardDecks.occupation).toEqual(deck)
    expect(first.privateEvents ?? []).toEqual([])
    expect(session.undoStep().ok).toBe(false)
    const restored = withBefore(forkSession(session), children)
    const last = restored.resolveChoice(1, '__skip__')
    expectRestored(restored, last)
    expect(last.state.players[3]!.resources.food).toBe(2)
  })

  it('exhausts both answers when an unpublished draw would precede another handoff', () => {
    const session = setup([pay, wood('p1'), draw, wood('p2')])
    session.takeAction(3, 'lessons-4')
    const first = takeWood(session, confirmPlayerSwitch(session))
    expect(first).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
    const result = session.resolveChoice(0, '__skip__')
    expectRestored(session, result)
  })

  it('keeps the first handoff until every reply that would overcommit a fixed payment has failed', () => {
    const session = setup([wood('p1'), draw, wood('p2'), pay])
    session.takeAction(3, 'lessons-4')
    const first = takeWood(session, confirmPlayerSwitch(session))
    expect(first).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
    expect(first.state.ordinaryCardDecks.occupation).toEqual(deck)
    expectRestored(session, session.resolveChoice(0, '__skip__'))
  })

  it('discards an unpublished draw and rolls back an already unguarded host', () => {
    const session = setup([pay, wood('p1'), draw])
    session.takeAction(3, 'lessons-4')
    const result = takeWood(session, confirmPlayerSwitch(session))
    expectRestored(session, result)
    expect(result.state.players[3]!.resources.food).toBe(2)
  })

  it('keeps the guard when an alternative answer can preserve the payment', () => {
    const session = setup([{
      type: 'seq', optional: true, targetPlayerId: 'p1',
      children: [{ type: 'leaf', actionId: 'gain', params: { wood: 1 } }, { ...pay, targetPlayerId: 'p4' }],
    }, wood('p2')])
    session.takeAction(3, 'lessons-4')
    const offered = confirmPlayerSwitch(session)
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'invalid'))
    expect(takeWood(session, offered)).toMatchObject({ ok: false, error: 'commandRejected' })
    const skipped = session.resolveChoice(0, '__skip__')
    expect(skipped.ok).toBe(true)
    expect(skipped.state.players[3]!.resources.food).toBe(2)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toMatchObject([{ guarded: true }])
  })

  it('does not guarantee a fixed before payment and Lessons with the same food before revealing a card', () => {
    const session = setup([draw, wood('p1'), pay])
    const result = session.takeAction(3, 'lessons-4')
    expect(result).toMatchObject({ ok: false, error: 'protectedObservationRejected', interaction: { stateId: 'idle' } })
    expect(result.privateEvents ?? []).toEqual([])
    expect(result.state.players[3]!.occupationHand).not.toContain(deck[0])
    expect(result.state.ordinaryCardDecks.occupation).toEqual(deck)
    expect(result.state.players[3]!.resources.food).toBe(2)
    expect(session.takeAction(3, 'forest').ok).toBe(true)
  })

  it('publishes the draw when the actor can afford both payments and charges the before cost only once', () => {
    const session = setup([draw, wood('p1'), pay], 4)
    const result = session.takeAction(3, 'lessons-4')
    expect(result.ok).toBe(true)
    expect(result.state.players[3]!.resources.food).toBe(4)
    expect(result.state.players[3]!.occupationHand).toContain(deck[0])
    const reply = takeWood(session, confirmPlayerSwitch(session))
    expect(reply.ok).toBe(true)
    expect(reply.state.players[3]!.resources.food).toBe(2)
    expect(reply.state.ordinaryCardDecks.occupation).toEqual(deck.slice(1))
  })

  it('keeps a published draw and rejects only the optional answer that would break the guarantee', () => {
    const session = setup([draw, {
      type: 'seq', optional: true, targetPlayerId: 'p1',
      children: [{ type: 'leaf', actionId: 'gain', params: { wood: 1 } }, { ...pay, targetPlayerId: 'p4' }],
    }])
    expect(session.takeAction(3, 'lessons-4').ok).toBe(true)
    expect(takeWood(session, confirmPlayerSwitch(session))).toMatchObject({ ok: false, error: 'commandRejected' })
    const skipped = session.resolveChoice(0, '__skip__')
    expect(skipped.ok).toBe(true)
    expect(skipped.state.players[3]!.resources.food).toBe(2)
    expect(skipped.state.players[3]!.occupationHand).toContain(deck[0])
    expect(skipped.state.ordinaryCardDecks.occupation).toEqual(deck.slice(1))
  })

  it('recovers a linked space from its owner’s first handoff across room restart and reconnect', async () => {
    const children = [pay, wood('p2')]
    const session = setup(children, 0)
    const helper = '__TEST_linked_space__'
    session.state.players[3]!.minorPlayed.push(helper)
    session.loadState(session.state)
    loadTestCardImpls(session, {
      [helper]: { listeners: [{
        id: helper, cardIds: [helper], mandatory: true, actionSpaces: ['day-laborer'], phases: ['immediatelyAfter'],
        handler: ({ actionSpaceUse }) => ({ sourceCard: helper, flow: { type: 'seq', children: [
          { type: 'leaf', actionId: 'gain', targetPlayerId: 'p1', params: { sheep: 1 } },
          { type: 'leaf', actionId: 'use-linked-space', params: { targetSpaceId: 'lessons-4', ...actionSpaceUse!.personUse! } },
        ] } }),
      }] },
    })
    const { interaction } = session.takeAction(3, 'day-laborer')
    assert.ok(interaction.stateId === 'wait' && interaction.playerIndex === 0 && interaction.request.kind === 'animal-reorg')
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
    const db = await createTestDatabase()
    try {
      const persistence = new PostgresRoomPersistence(db)
      await persistence.save('linked', serializeSessionSnapshot(session.state, session), {
        createdBy: null, maxPlayers: 4, customCardDbIds: [], status: 'playing', players: [],
      })
      const restored = withBefore(new GameSession(rehydrateState((await persistence.load('linked'))!.serialized!)), children)
      const handoff = restored.resolveChoice(0, 'confirm', { zones: interaction.request.zones })
      expect(restored.buildSyncPayload(handoff, [restored.state.players[3]!.id]).interaction)
        .toMatchObject({ playerIndex: 3, promptKey: 'ui.confirmPlayerSwitchUnpayable' })
      expect(restored.buildSyncPayload(handoff, [restored.state.players[0]!.id]).interaction)
        .toMatchObject({ promptKey: 'ui.confirmPlayerSwitch' })
      const reconnected = withBefore(forkSession(restored), children)
      const result = takeWood(reconnected, confirmPlayerSwitch(reconnected))
      expect(result.state.players[3]!.resources.food).toBe(0)
      expect(reconnected.createSessionPrivateCursor().continuationHandoffs).toBeUndefined()
      expectRestored(reconnected, result, 'day-laborer')
    } finally {
      await db.close()
    }
  })
})
