import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { goodsOf, offers, ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'H060_BakersKitchen'
const start = (majors: string[], minors: string[], grain: number) => mixedSession(6, (s, p) => {
  p.minorHand = [id]
  p.improvements = majors
  p.minorPlayed = minors
  s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !majors.includes(card))
  Object.assign(p.resources, { stone: 2, grain, food: 0 })
})

it('returns the only oven, then bakes two grain', () => {
  const session = start(['Major_ClayOven'], [], 3)
  let r = ok(playImprovement(session, id))
  expect(r.state.players[0]!.improvements).toEqual([])
  expect(r.state.availableMajorImprovements).toContain('Major_ClayOven')
  r = ok(resolveNonSkipChoice(session, r))
  if (goodsOf(r).grain === 3) r = ok(session.resolveChoice(0, `count-${id}-2`))
  expect(goodsOf(r)).toMatchObject({ grain: 1, food: 10, stone: 0 })
})

it('lets the player choose between a major and a minor oven and decline baking', () => {
  const session = start(['Major_StoneOven'], ['E064_SimpleOven'], 1)
  let r = ok(playImprovement(session, id))
  expect(offers(r)).toHaveLength(2)
  r = ok(session.resolveChoice(0, offers(r)[1]!.value))
  expect(r.state.players[0]).toMatchObject({ improvements: ['Major_StoneOven'], minorPlayed: [id] })
  r = ok(resolveSkipChoice(session, r))
  expect(goodsOf(r).grain).toBe(1)
})

it.each([[[]], [['Major_Fireplace1']]])('cannot be played with %j', majors => {
  const session = start(majors, [], 1)
  const r = session.takeAction(0, 'major-improvement')
  expect(offers(r).some(offer => offer.value === id)).toBe(false)
  expect(r.state.players[0]!.minorPlayed).toEqual([])
})
