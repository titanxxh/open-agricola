import { confirmTurns } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H127_MotherOfTwins'

it.each(['twice', 'short', 'last', 'single'])('twins %s', mode => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(10, (_, p) => {
    p.occupationPlayed = [id]
    p.minorHand = [sourceCard]
    p.resources.food = mode === 'short' ? 3 : 10
    setActiveWorkerCount(p, mode === 'last' ? 4 : mode === 'twice' ? 1 : 2)
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => ({
    type: 'seq', children: Array.from({ length: mode === 'twice' ? 2 : 1 }, () => ({
      type: 'leaf', actionId: 'family-growth', sourceCard, actionContext: { skipRoomCheck: true, trueAction: true },
    })),
  }) } } })
  let r = playMinor(session, sourceCard)
  if (mode === 'twice' || mode === 'single') r = resolveNonSkipChoice(session, r)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r).food).toBe(mode === 'short' ? 3 : mode === 'last' ? 10 : 6)
  expect(r.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(mode === 'short' ? 3 : mode === 'last' ? 5 : 4)
})

it('resets after another player takes a turn', () => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(14, (_, p) => {
    p.occupationPlayed = [id]
    p.minorHand = [sourceCard]
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => ({
    type: 'leaf', actionId: 'family-growth', sourceCard, actionContext: { skipRoomCheck: true },
  }) } } })
  const r = resolveNonSkipChoice(session, playMinor(session, sourceCard))
  expect(goodsOf(r).food).toBe(6)
  confirmTurns(session, r)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  const next = session.takeAction(0, 'urgent-wish-children')
  ok(next)
  expect(next.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(5)
  expect(goodsOf(next).food).toBe(6)
})

it('allows another pair on the next turn after passing the seat', () => {
  const session = mixedSession(14, (_, p) => {
    p.occupationPlayed = [id, 'grant']
    setActiveWorkerCount(p, 1)
  })
  loadTestCardImpls(session, { grant: { listeners: [{
    id: 'grant', cardIds: ['grant'], actionSpaces: ['grain-seeds'], phases: ['after'],
    handler: () => ({ sourceCard: 'grant', flow: { type: 'seq', children: [
      { type: 'leaf', actionId: 'family-growth', sourceCard: 'grant', actionContext: { skipRoomCheck: true } },
      { type: 'leaf', actionId: 'recall-placed-worker', sourceCard: 'grant', params: { workerId: '1' } },
    ] } }),
  }] } })
  const first = resolveNonSkipChoice(session, session.takeAction(0, 'grain-seeds'))
  expect(goodsOf(first).food).toBe(6)
  confirmTurns(session, first)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  const next = session.takeAction(0, 'urgent-wish-children')
  ok(next)
  const done = resolveNonSkipChoice(session, next)
  expect(goodsOf(done).food).toBe(2)
  expect(done.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(5)
})
