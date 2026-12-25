import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok, goodsOf } from './_helpers/single-card-session'

const id = 'G078_Dormer'

it.each([1, 2])('discounts one reed per room with %i reed left', reed => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { wood: 10, reed })
  })
  let r = ok(session.takeAction(0, 'farm-expansion'))
  const build = r.interaction.request.options?.find(o => o.labelKey === 'actions.construct.name')
  if (build) ok(session.resolveChoice(0, build.value))
  r = session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }, { row: 2, col: 1 }] })
  expect(r.ok).toBe(reed === 2)
  if (reed === 2) expect(goodsOf(r)).toMatchObject({ wood: 0, reed: 0 })
})

it('waives the reed for a renovation', () => {
  const session = mixedSession(14, (_, p) => {
    p.minorPlayed = [id]
    p.resources.clay = 2
  })
  expect(ok(session.takeAction(0, 'house-redevelopment')).state.players[0]!.houseType).toBe('clay')
})

it.each([true, false])('discounts a minor only when in play %s', active => {
  const target = 'H053_LandingNet'
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = active ? [id] : []
    p.minorHand = [target]
  })
  expect(playMinor(session, target).state.players[0]!.minorPlayed.includes(target)).toBe(active)
})

it('requires a vegetable field', () => {
  const session = mixedSession(6, (_, p) => { p.minorHand = [id] })
  expect(playMinor(session, id).state.players[0]!.minorPlayed).not.toContain(id)
})
