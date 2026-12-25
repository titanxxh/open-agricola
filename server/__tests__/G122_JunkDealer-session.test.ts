import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, use } from './_helpers/single-card-session'

const CARD_ID = 'G122_JunkDealer'
afterEach(disposeCardSessions)

describe('G122 Junk Dealer', () => {
  const setup = (seat = 0) => cardSession({ players: 4, reveal: ['sheep-market'] }, (player, state) => {
    state.currentPlayerIndex = seat
    player.occupationPlayed = [CARD_ID]
  })

  it.each([
    { space: 'fishing', total: { food: 1, clay: 1, reed: 0 } },
    { space: 'traveling-players', total: { food: 1, clay: 1, reed: 0 } },
    { space: 'sheep-market', total: { sheep: 1, clay: 0, reed: 1 } },
  ])('positive: $space also gives the matching resource', ({ space, total }) => {
    expect(goodsOf(use(setup(), space))).toMatchObject(total)
  })

  it('negative: Day Laborer, a building resource space or an opponent gives nothing', () => {
    expect(goodsOf(use(setup(), 'day-laborer'))).toMatchObject({ food: 2, clay: 0, reed: 0 })
    expect(goodsOf(use(setup(), 'reed-bank'))).toMatchObject({ clay: 0, reed: 1 })
    const opponent = use(setup(1), 'fishing', 1)
    expect([0, 1].map(seat => goodsOf(opponent, seat).clay)).toEqual([0, 0])
  })
})
