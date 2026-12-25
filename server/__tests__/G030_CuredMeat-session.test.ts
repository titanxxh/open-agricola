import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'
import { flOptions } from './_helpers/classic-fl'

const id = 'G030_CuredMeat'

it.each([0, 1, 2, -1])('stores %i food from two cooked boars, or no food from sheep', amount => {
  const species = amount < 0 ? 'sheep' : 'boar'
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.improvements = ['Major_Fireplace1']
    p.resources[species] = 2
    p.resources.food = 0
    p.cardStates[id] = { counters: { food: 3 } }
    p.pastures = [{ id: 'a', animalType: species, animalCount: 2, tiles: [{ row: 0, col: 1 }] }]
  })
  const menu = ok(session.takeAnytimeAction(0, 'exchange'))
  const option = flOptions(menu).find(o => o.sourceCard === 'Major_Fireplace1' && !o.disabled)!
  let r = ok(session.resolveChoice(0, 'bulk:' + option.value.split(':')[1] + '=2'))
  expect(goodsOf(r)[species]).toBe(0)
  expect(goodsOf(r).food).toBe(4)
  if (amount >= 0) {
    const options = flOptions(r)
    expect(options).toHaveLength(3)
    r = ok(session.resolveChoice(0, amount ? options[amount - 1]!.value : '__skip__'))
  }
  const stored = Math.max(amount, 0)
  expect(goodsOf(r).food).toBe(4 - stored)
  expect(r.state.players[0]!.cardStates[id]!.counters!.food).toBe(3 + stored)
  expect(bonusScore(r, id)).toBe(stored ? 4 : 3)
})
