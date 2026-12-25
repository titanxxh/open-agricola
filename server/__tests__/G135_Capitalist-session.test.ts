import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, bonusScore } from './_helpers/card-play-lifecycle'
import { ok, goodsOf } from './_helpers/single-card-session'
import { flOptions } from './_helpers/classic-fl'

const id = 'G135_Capitalist'

it.each([[5, 4], [8, 3], [11, 2], [13, 1], [14, 0]])('chooses a four-point category in round %i and gains %i wood', (round, wood) => {
  const session = mixedSession(round, (s, p, q) => {
    p.occupationHand = [id]
    q.resources.grain = 8
    s.players[2]!.resources.grain = 1
  }, 3)
  const r = playOccupation(session, id)
  expect(goodsOf(r).wood).toBe(wood)
  expect(flOptions(r).map(o => o.value)).toEqual(['grains', 'vegetables', 'sheeps', 'boars', 'cattles', 'fields', 'pastures', 'stables'])
  expect(session.resolveChoice(0, 'farmers').ok).toBe(false)
  const done = ok(session.resolveChoice(0, 'grains'))
  expect([0, 1, 2].map(i => bonusScore(done, id, i))).toEqual([-1, 4, 1])
})

it('uses the whole adjusted score', () => {
  const session = mixedSession(9, (_, p, q) => {
    p.occupationPlayed = [id]
    p.cardStates[id] = { extraData: { category: 'sheeps' } }
    q.minorPlayed = ['F083_Ram']
    q.resources.sheep = 3
    q.pastures = [{ id: 'p', tiles: [{ row: 0, col: 0 }, { row: 0, col: 1 }], animalType: 'sheep', animalCount: 3 }]
  }, 3)
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect(bonusScore(r, id, 1)).toBe(2)
  expect(bonusScore(r, id)).toBe(-1)
})
