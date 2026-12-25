import { loadTestCardImpls } from './_helpers/session-fixtures'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H087_HouseDecorator'

it.each(['clay', 'reed', 'short', 'normal'])('renovate then pay %s', mode => {
  const session = mixedSession(14, (_, p) => {
    p.occupationPlayed = mode === 'normal' ? [id] : [id, 'D121_ClayPlasterer']
    Object.assign(p.resources, { clay: mode === 'normal' ? 4 : mode === 'clay' ? 3 : 1, reed: mode === 'reed' ? 3 : mode === 'normal' ? 3 : 1 })
  })
  let r = session.takeAction(0, 'house-redevelopment')
  expect(r.state.players[0]!.houseType).toBe('clay')
  if (mode === 'short') {
    expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    return
  }
  r = resolveNonSkipChoice(session, r)
  ok(r)
  expect(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }, { row: 0, col: 1 }] }).ok).toBe(false)
  r = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })
  ok(r)
  expect(r.state.players[0]!.rooms).toBe(3)
  expect(goodsOf(r)).toMatchObject({ reed: 0, clay: 0 })
})

it('discounts the fixed price before a clay rebate', () => {
  const session = mixedSession(14, (_, p) => {
    p.occupationPlayed = [id, 'D121_ClayPlasterer', 'rebate']
    Object.assign(p.resources, { clay: 1, reed: 3 })
  })
  loadTestCardImpls(session, { rebate: { listeners: [{
    id: 'rebate', cardIds: ['rebate'], actions: ['construct'], phases: ['after'],
    handler: () => ({ sourceCard: 'rebate', flow: { type: 'leaf', actionId: 'gain', sourceCard: 'rebate', params: { clay: 1 } } }),
  }] } })
  const r = resolveNonSkipChoice(session, session.takeAction(0, 'house-redevelopment'))
  expect(goodsOf(r)).toMatchObject({ clay: 0, reed: 2 })
  const done = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })
  ok(done)
  expect(done.state.players[0]!.rooms).toBe(3)
  expect(goodsOf(done)).toMatchObject({ reed: 0, clay: 1 })
})
