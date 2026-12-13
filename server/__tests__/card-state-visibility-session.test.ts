import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { defineMinorCard } from '../../shared/cards/card-source'
import { getActiveCardRegistry } from '../../shared/cards/active-registry'
import { rehydrateState, serializeSessionSnapshot, serializeState } from '../../shared/session/serialization'
import { frameForPerspective } from '../../replay-viewer/src/model'
import { buildRoomHistoryPage } from '../../shared/session/history-window'

import { CARD_ID, visibilitySource, createVisibilitySession } from './_helpers/card-visibility'
const INTERNAL = 'INTERNAL_CARD_SENTINEL'
const PRIVATE = 'OWNER_CARD_SECRET'
const STACK = 'INTERNAL_STACK_SENTINEL'

const checkVisible = (value: unknown, owner: boolean) => {
  const json = JSON.stringify(value)
  for (const sentinel of [INTERNAL, STACK, '8675912']) expect(json.includes(sentinel), sentinel).toBe(false)
  if (owner) expect(json).toContain(PRIVATE)
  else expect(json).not.toContain(PRIVATE)
}

describe('explicit Card State visibility', () => {
  it('shares isolated presentation results with worker return previews for one serialization only', () => {
    const session = createVisibilitySession()
    try {
      const owner = session.state.players[0]!
      const chair = 'C022_BasketChair'
      owner.minorPlayed.push(chair)
      owner.cardStates[chair] = { extraData: { heldWorkerId: 'chair-worker' } }
      let calls = 0
      const source = defineMinorCard({
        meta: visibilitySource.meta,
        presentation: { counters: ['visibleCount'] },
        impl: { effect: {
          id: CARD_ID,
          getStatePresentation: player => {
            calls++
            player.cardStates[chair]!.extraData!.heldWorkerId = 'isolated'
            player.resources.wood++
            return player.cardStates[CARD_ID]?.flagged ? { heldWorkerId: 'other-worker' } : {}
          },
        } },
      })
      session.withCtx(() => getActiveCardRegistry()!.loadImpl(CARD_ID, source.impl))
      const serialize = () => session.withCtx(() => serializeState(session.state, { actionHooks: session.actionHooks })).players[0]!
      const wood = owner.resources.wood
      const first = serialize()
      expect(calls).toBe(1)
      expect(first.cardStatePresentation[CARD_ID]).toMatchObject({ counters: { visibleCount: 2 }, heldWorkerId: 'other-worker' })
      expect(first.cardStatePresentation[chair]?.heldWorkerId).toBe('chair-worker')
      expect(first.scheduledEffects.map(entry => entry.sourceCard).sort()).toEqual([chair, CARD_ID].sort())
      expect(first.scheduledEffects.every(entry => entry.timing === 'afterReturnHomeHooks')).toBe(true)
      expect(owner.resources.wood).toBe(wood)
      expect(owner.cardStates[chair]?.extraData?.heldWorkerId).toBe('chair-worker')
      owner.cardStates[CARD_ID]!.flagged = false
      delete owner.cardStates[chair]!.extraData!.heldWorkerId
      const second = serialize()
      expect(calls).toBe(2)
      expect(second.cardStatePresentation[CARD_ID]?.heldWorkerId).toBeUndefined()
      expect(second.scheduledEffects).toEqual([])
    } finally {
      session.dispose()
    }
  })

  it('keeps generic internal/private writes out of public audit events and preserves recovery and undo behavior', () => {
    const session = createVisibilitySession()
    session.loadState(session.state)
    const saved = session.withCtx(() => serializeSessionSnapshot(session.state, session))
    const restored = new GameSession(rehydrateState(saved))
    restored.withCtx(() => getActiveCardRegistry()!.loadImpl(CARD_ID, visibilitySource.impl))
    const response = session.takeAction(0, 'forest')
    const replayed = restored.takeAction(0, 'forest')
    expect(response.ok).toBe(true)
    expect(replayed.ok).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(saved.state.players[0]!.resources.food + 1)
    expect(replayed.state.players[0]!.resources).toEqual(response.state.players[0]!.resources)
    expect(replayed.interaction).toEqual(response.interaction)
    const writes = response.state.events.filter((event) => event.type === 'card.stateChanged' && event.cardId === CARD_ID)
    expect(writes.length).toBeGreaterThan(0)
    expect(writes.every((event) => !Object.hasOwn(event, 'value'))).toBe(true)
    expect(response.state.events).toContainEqual(expect.objectContaining({ type: 'card.infoboxChanged', text: 'Updated public display' }))
    expect(response.state.events).toContainEqual(expect.objectContaining({ type: 'resource.moved', sourceCardId: CARD_ID, resources: { food: 1 } }))
    expect(response.state.log).toContainEqual(expect.objectContaining({ key: 'log.cardInfoboxChanged' }))
    for (const viewer of ['p1', 'p2', null]) checkVisible(session.buildSyncPayload(response, viewer === null ? [] : [viewer]), viewer === 'p1')
    const undone = session.undoAction()
    expect(undone.ok).toBe(true)
    expect(undone.state.players[0]!.resources).toEqual(saved.state.players[0]!.resources)
    for (const viewer of ['p1', 'p2', null]) {
      checkVisible(session.buildSyncPayload(undone, viewer === null ? [] : [viewer]), viewer === 'p1')
      expect(JSON.stringify(buildRoomHistoryPage(session.withCtx(() => serializeState(undone.state, {})), viewer === null ? [] : [viewer])).includes(INTERNAL)).toBe(false)
    }
  })
  it('sends only declared public facts and owner-private values in normal, dev and Replay seat views', () => {
    const session = createVisibilitySession()
    const before = JSON.stringify(session.state)
    for (const mode of ['viewer', 'dev-viewer'] as const) for (const viewer of ['p1', 'p2', null]) {
      const payload = session.buildSyncPayload(session.getState(), viewer === null ? [] : [viewer], mode)
      checkVisible(payload, viewer === 'p1')
      expect(payload.state.players[0]!.cardStatePresentation[CARD_ID]).toEqual({
        counters: { visibleCount: 2 }, infobox: 'Public display', resourceGroups: [{ wood: 1, clay: 1 }],
      })
      expect(payload.state.players[0]!.cardStates).toEqual(viewer === 'p1' ? { [CARD_ID]: { privateData: { secret: PRIVATE } } } : {})
    }
    const frame = session.withCtx(() => serializeState(session.state, {}))
    checkVisible(frameForPerspective(frame, 'p1'), true)
    checkVisible(frameForPerspective(frame, 'p2'), false)
    expect(JSON.stringify(frameForPerspective(frame, 'open'))).toContain(INTERNAL)
    const recovery = session.withCtx(() => serializeSessionSnapshot(session.state, session))
    for (const sentinel of [INTERNAL, PRIVATE, STACK, '8675912']) expect(JSON.stringify(recovery)).toContain(sentinel)
    expect(JSON.stringify(session.state)).toBe(before)
  })
})
