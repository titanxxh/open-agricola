import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'F059_BakedPotatoes'
afterEach(disposeCardSessions)

describe('F059 Baked Potatoes', () => {
  const cook = (improvements: string[], inPlay = true) => turnIntoFood(cardSession({}, player => {
    player[inPlay ? 'minorPlayed' : 'minorHand'] = [CARD_ID]
    player.improvements = improvements
    player.resources.vegetable = 2
  }), { vegetable: 1 })

  it.each(['Major_ClayOven', 'Major_StoneOven'])('positive: with %s one vegetable becomes four food', oven => {
    expect(goodsOf(cook([oven]))).toMatchObject({ vegetable: 1, food: 4 })
  })

  it('negative: without an oven, or with the card in hand, the vegetable gives only the usual food', () => {
    expect(goodsOf(cook([])).food).toBe(1)
    expect(goodsOf(cook(['Major_Fireplace1'])).food).toBe(2)
    expect(goodsOf(cook(['Major_ClayOven'], false)).food).toBe(1)
  })
})
