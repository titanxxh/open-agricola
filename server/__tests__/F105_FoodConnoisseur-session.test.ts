import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, stackOn, use } from './_helpers/single-card-session'

const CARD_ID = 'F105_FoodConnoisseur'
afterEach(disposeCardSessions)

describe('F105 Food Connoisseur', () => {
  const PILE = ['clay', 'vegetable', 'stone', 'grain', 'wood', 'reed']
  const setup = (stack = PILE) => cardSession({ players: 4 }, player => {
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: [...stack] } }
  })

  it('positive: playing it builds the pile from clay to reed', () => {
    expect(stackOn(playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID), CARD_ID)).toEqual(PILE)
  })

  it.each([
    { space: 'day-laborer', food: 2 },
    { space: 'fishing', food: 1 },
    { space: 'traveling-players', food: 1 },
  ])('positive: $space also gives the top good', ({ space, food }) => {
    const response = use(setup(), space)
    expect(goodsOf(response)).toMatchObject({ food, reed: 1, wood: 0 })
    expect(stackOn(response, CARD_ID)).toEqual(PILE.slice(0, 5))
  })

  it('negative: another space, or an empty pile, gives nothing', () => {
    const clay = use(setup(), 'clay-pit')
    expect(goodsOf(clay)).toMatchObject({ clay: 1, reed: 0 })
    expect(stackOn(clay, CARD_ID)).toHaveLength(6)
    expect(goodsOf(use(setup([]), 'fishing'))).toMatchObject({ food: 1, reed: 0 })
  })
})
