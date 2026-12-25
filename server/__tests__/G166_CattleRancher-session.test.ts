import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G166_CattleRancher'
afterEach(disposeCardSessions)

describe('G166 Cattle Rancher', () => {
  const setup = (round: number, food: number) => cardSession({ players: 4, round }, player => {
    player.occupationPlayed = [CARD_ID]
    player.resources.food = food
  })

  it.each([
    { round: 5, food: 1, left: 2 },
    { round: 6, food: 0, left: 2 },
    { round: 6, food: 1, left: 3 },
  ])('positive: in round $round with $food food Day Laborer brings one cattle and leaves $left food', ({ round, food, left }) => {
    const session = setup(round, food)
    expect(goodsOf(accept(session, use(session, 'day-laborer')))).toMatchObject({ cattle: 1, food: left })
  })

  it('negative: declining, no food before round 6 or another space brings no cattle', () => {
    const session = setup(5, 1)
    expect(goodsOf(skip(session, use(session, 'day-laborer')))).toMatchObject({ cattle: 0, food: 3 })
    expect(offersCard(use(setup(5, 0), 'day-laborer'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(6, 1), 'fishing'), CARD_ID)).toBe(false)
  })
})
