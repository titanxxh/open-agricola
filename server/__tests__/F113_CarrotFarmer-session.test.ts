import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, storedOn, use } from './_helpers/single-card-session'

const CARD_ID = 'F113_CarrotFarmer'
afterEach(disposeCardSessions)

describe('F113 Carrot Farmer', () => {
  const setup = (food: number, vegetable = 3) => cardSession({}, player => {
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { vegetable } } }
    player.resources.food = food
  })

  it('positive: playing it stores three vegetables', () => {
    const response = playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(storedOn(response, CARD_ID, 'vegetable')).toBe(3)
    expect(goodsOf(response).vegetable).toBe(0)
  })

  it('positive: Farmland sells one vegetable for one food', () => {
    const session = setup(2)
    const response = accept(session, use(session, 'farmland'))
    expect(goodsOf(response)).toMatchObject({ food: 1, vegetable: 1 })
    expect(storedOn(response, CARD_ID, 'vegetable')).toBe(2)
  })

  it('negative: declining, no food, an empty card or another space sells nothing', () => {
    const session = setup(2)
    expect(goodsOf(skip(session, use(session, 'farmland')))).toMatchObject({ food: 2, vegetable: 0 })
    expect(offersCard(use(setup(0), 'farmland'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(2, 0), 'farmland'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(2), 'fishing'), CARD_ID)).toBe(false)
  })
})
