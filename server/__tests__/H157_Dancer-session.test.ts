import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'H157_Dancer'
afterEach(disposeCardSessions)

describe('H157 Dancer', () => {
  const setup = (food: number, seat = 0) => cardSession({ players: 4 }, (player, state) => {
    state.currentPlayerIndex = seat
    player.occupationPlayed = [CARD_ID]
    stock(state, 'traveling-players', { food })
    stock(state, 'fishing', { food: 1 })
  })

  it.each([1, 3])('positive: %s food on Traveling Players is topped up to four', food => {
    expect(goodsOf(use(setup(food), 'traveling-players')).food).toBe(4)
  })

  it('negative: four or more food, another space or an opponent gives nothing more', () => {
    expect(goodsOf(use(setup(4), 'traveling-players')).food).toBe(4)
    expect(goodsOf(use(setup(6), 'traveling-players')).food).toBe(6)
    expect(goodsOf(use(setup(1), 'fishing')).food).toBe(1)
    const opponent = use(setup(1, 1), 'traveling-players', 1)
    expect([0, 1].map(seat => goodsOf(opponent, seat).food)).toEqual([0, 1])
  })
})
