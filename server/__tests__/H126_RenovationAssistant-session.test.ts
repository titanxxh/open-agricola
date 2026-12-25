import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'H126_RenovationAssistant'
afterEach(disposeCardSessions)

describe('H126 Renovation Assistant', () => {
  const setup = (round: number, food: number) => cardSession({ round }, player => {
    player.occupationPlayed = [CARD_ID]
    player.resources.food = food
  })

  it.each([
    { round: 1, cost: 8 },
    { round: 4, cost: 8 },
    { round: 5, cost: 7 },
    { round: 14, cost: 3 },
  ])('positive: in round $round Day Laborer sells the resources for $cost food', ({ round, cost }) => {
    const session = setup(round, cost)
    expect(goodsOf(accept(session, use(session, 'day-laborer')))).toMatchObject({ clay: 2, reed: 2, stone: 2, food: 2 })
  })

  it('negative: declining, one food too little or another space sells nothing', () => {
    const session = setup(14, 3)
    expect(goodsOf(skip(session, use(session, 'day-laborer')))).toMatchObject({ clay: 0, reed: 0, stone: 0, food: 5 })
    expect(offersCard(use(setup(1, 7), 'day-laborer'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(1, 9), 'fishing'), CARD_ID)).toBe(false)
  })
})
