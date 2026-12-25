import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G013_Engineering'

it.each(['late', 'clay', 'short', 'reed', 'early', 'occupation'])('renovation %s', mode => {
  const session = mixedSession(mode === 'early' ? 1 : mode === 'reed' || mode === 'short' ? 2 : 14, (_, p) => {
    p.minorHand = [id]
    if (mode === 'occupation') p.occupationPlayed = ['A116_WoodCutter']
    if (mode === 'clay') p.houseType = 'clay'
    p.resources.clay = mode === 'reed' ? 2 : mode === 'short' ? 1 : 0
  })
  let r = playMinor(session, id)
  const success = ['late', 'clay', 'reed'].includes(mode)
  if (success) r = resolveNonSkipChoice(session, r)
  ok(r)
  expect(r.state.players[0]!.houseType).toBe(mode === 'clay' ? 'stone' : success ? 'clay' : 'wood')
  expect(r.state.players[0]!.minorPlayed.includes(id)).toBe(mode !== 'occupation')
  if (success) expect(goodsOf(r).clay).toBe(0)
})

it('selects direct stone on a five-room wood house', () => {
  const session = mixedSession(14, (_, p) => {
    p.minorHand = [id]
    p.minorPlayed = ['C013_WoodSlideHammer']
    p.rooms = 5
    p.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }]
  })
  const r = resolveNonSkipChoice(session, playMinor(session, id))
  expect(r.interaction).toMatchObject({ promptKey: 'ui.interactionChooseRenovationTarget' })
  const done = session.resolveChoice(0, 'stone')
  ok(done)
  expect(done.state.players[0]!.houseType).toBe('stone')
})
