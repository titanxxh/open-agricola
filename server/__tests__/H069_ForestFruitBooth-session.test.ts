import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'H069_ForestFruitBooth'
afterEach(disposeCardSessions)

describe('H069 Forest Fruit Booth', () => {
  const setup = (wood: number, food: number) => cardSession({}, (player, state) => {
    player.minorPlayed = [CARD_ID]
    player.resources.food = food
    stock(state, 'forest', { wood })
  })

  it.each([
    { wood: 4, cost: 4 },
    { wood: 5, cost: 3 },
    { wood: 6, cost: 2 },
    { wood: 7, cost: 1 },
    { wood: 9, cost: 1 },
  ])('positive: taking $wood wood sells one vegetable for $cost food', ({ wood, cost }) => {
    const session = setup(wood, 4)
    expect(goodsOf(accept(session, use(session, 'forest')))).toMatchObject({ wood, vegetable: 1, food: 4 - cost })
  })

  it('negative: declining, three wood or too little food sells nothing', () => {
    const session = setup(4, 4)
    expect(goodsOf(skip(session, use(session, 'forest')))).toMatchObject({ vegetable: 0, food: 4 })
    expect(offersCard(use(setup(3, 8), 'forest'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(4, 3), 'forest'), CARD_ID)).toBe(false)
  })
})
