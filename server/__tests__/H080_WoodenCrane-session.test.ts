import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, offersCard, pick, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'H080_WoodenCrane'
afterEach(disposeCardSessions)

describe('H080 Wooden Crane', () => {
  const setup = (food: number) => cardSession({ round: 10, reveal: ['western-quarry', 'eastern-quarry'] }, (player, state) => {
    player.minorPlayed = [CARD_ID]
    player.resources.food = food
    for (const quarry of ['western-quarry', 'eastern-quarry']) stock(state, quarry, { stone: 1 })
  })

  it.each(['western-quarry', 'eastern-quarry'])('positive: %s gives one additional stone for free or two for one food', quarry => {
    const free = setup(1)
    expect(goodsOf(pick(free, use(free, quarry), { gained: { stone: 1 } }))).toMatchObject({ stone: 2, food: 1 })
    const paid = setup(1)
    expect(goodsOf(pick(paid, use(paid, quarry), { paid: { food: 1 }, gained: { stone: 2 } }))).toMatchObject({ stone: 3, food: 0 })
  })

  it('positive: without food the single additional stone comes without a question', () => {
    const response = use(setup(0), 'western-quarry')
    expect(goodsOf(response).stone).toBe(2)
    expect(offersCard(response, CARD_ID)).toBe(false)
  })

  it('negative: another space gives no stone', () => {
    expect(goodsOf(use(setup(1), 'clay-pit'))).toMatchObject({ clay: 1, stone: 0, food: 1 })
  })
})
