import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { bonusScore } from './_helpers/card-play-lifecycle'

const id = 'H133_OvenCleaner'

it.each([
  [1, ['Major_ClayOven', 'Major_StoneOven'], 1],
  [1, ['Major_ClayOven'], 1],
  [1, ['Major_Fireplace1'], 0],
  [0, ['Major_ClayOven'], 0],
] as const)('owner %i, baker with %j passes %i food', (owner, improvements, passed) => {
  const session = mixedSession(6, (s, p) => {
    s.players[owner]!.occupationPlayed = [id]
    p.improvements = [...improvements]
    p.fields = []
    for (const player of s.players) player.resources.food = 0
    p.resources.grain = improvements.length
  }, 3)
  let r = ok(session.takeAction(0, 'grain-utilization'))
  if (improvements.length > 1) r = ok(session.resolveChoice(0, `bulk:${improvements.map(card => `${card}=1`).join(',')}`))
  const rates = { Major_ClayOven: 5, Major_StoneOven: 4, Major_Fireplace1: 2 }
  const total = improvements.reduce((sum, card) => sum + rates[card], 0)
  expect(goodsOf(r).grain).toBe(0)
  expect(goodsOf(r).food).toBe(total - passed)
  if (owner) expect(goodsOf(r, owner).food).toBe(passed)
})

it('scores two points per oven for every player', () => {
  const session = mixedSession(6, (s, p, q) => {
    p.occupationPlayed = [id]
    p.improvements = ['Major_Fireplace1']
    q.improvements = ['Major_ClayOven', 'Major_StoneOven']
    s.players[2]!.minorPlayed = ['E064_SimpleOven']
  }, 3)
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect([0, 1, 2].map(i => bonusScore(r, id, i))).toEqual([0, 4, 2])
})
