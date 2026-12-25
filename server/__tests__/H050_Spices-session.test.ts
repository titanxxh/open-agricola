import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, graze, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'H050_Spices'
afterEach(disposeCardSessions)

describe('H050 Spices', () => {
  const cook = (goods: { vegetable?: number; sheep?: number; boar?: number; cattle?: number }, improvements = ['Major_Fireplace1']) => goodsOf(turnIntoFood(cardSession({}, player => {
    player.minorPlayed = [CARD_ID]
    player.improvements = improvements
    for (const animal of ['sheep', 'boar', 'cattle'] as const) if (goods[animal]) graze(player, animal, goods[animal])
    player.resources.vegetable = goods.vegetable ?? 0
  }), goods)).food

  it.each([
    { goods: { vegetable: 2 }, food: 6 },
    { goods: { boar: 1 }, food: 3 },
    { goods: { cattle: 1 }, food: 4 },
  ])('positive: a Fireplace turns $goods into $food food', ({ goods, food }) => {
    expect(cook(goods)).toBe(food)
  })

  it('negative: sheep, and a vegetable eaten raw, give nothing more', () => {
    expect(cook({ sheep: 1 })).toBe(2)
    expect(cook({ vegetable: 1 }, [])).toBe(1)
  })
})
