import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf, storedOn, use } from './_helpers/single-card-session'

const CARD_ID = 'F057_WormBait'
afterEach(disposeCardSessions)

describe('F057 Worm Bait', () => {
  const setup = (food: number, seat = 0) => cardSession({ round: 4 }, (player, state) => {
    state.currentPlayerIndex = seat
    player.minorPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { food } } }
  })

  it('positive: Farmland adds two food to the card', () => {
    const response = use(setup(1), 'farmland')
    expect(storedOn(response, CARD_ID, 'food')).toBe(3)
    expect(goodsOf(response).food).toBe(0)
  })

  it('positive: Fishing pays out the food on the card', () => {
    const response = use(setup(4), 'fishing')
    expect(goodsOf(response).food).toBe(5)
    expect(storedOn(response, CARD_ID, 'food')).toBe(0)
  })

  it.each([{ before: 3, after: 2 }, { before: 0, after: 0 }])('positive: a harvest leaves $after of $before food', ({ before, after }) => {
    expect(storedOn(endRound(setup(before)), CARD_ID, 'food')).toBe(after)
  })

  it('negative: an opponent\'s Farmland and Fishing change nothing', () => {
    expect(storedOn(use(setup(1, 1), 'farmland', 1), CARD_ID, 'food')).toBe(1)
    const fishing = use(setup(1, 1), 'fishing', 1)
    expect(storedOn(fishing, CARD_ID, 'food')).toBe(1)
    expect(goodsOf(fishing, 1).food).toBe(1)
  })
})
