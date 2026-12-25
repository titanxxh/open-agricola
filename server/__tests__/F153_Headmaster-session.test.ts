import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, storedOn } from './_helpers/single-card-session'

const CARD_ID = 'F153_Headmaster'
afterEach(disposeCardSessions)

describe('F153 Headmaster', () => {
  const HAND = 'F106_Architect'
  const setup = (seat: number, food: number) => cardSession({ players: 4 }, (player, state) => {
    state.currentPlayerIndex = seat
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { food } } }
    state.players[seat]!.occupationHand = [HAND]
  })

  it('positive: another player\'s occupation places one food on the card', () => {
    const response = playOccupation(setup(1, 2), HAND, 1)
    expect(response.state.players[1]!.occupationPlayed).toContain(HAND)
    expect(storedOn(response, CARD_ID, 'food')).toBe(3)
    expect(goodsOf(response).food).toBe(0)
  })

  it('positive: the food on the card pays the owner\'s occupation cost', () => {
    const response = playOccupation(setup(0, 2), HAND)
    expect(response.state.players[0]!.occupationPlayed).toContain(HAND)
    expect(storedOn(response, CARD_ID, 'food')).toBe(1)
  })

  it.each([{ food: 3, points: 0 }, { food: 4, points: 1 }, { food: 9, points: 2 }])('positive: $food food score $points points', ({ food, points }) => {
    expect(bonusScore(setup(0, food).getState(), CARD_ID)).toBe(points)
  })

  it('negative: an empty card cannot pay the cost', () => {
    expect(setup(0, 0).takeAction(0, 'lessons').ok).toBe(false)
  })
})
