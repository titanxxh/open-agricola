import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, offersCard, pick, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'F137_WheelbarrowPusher'
afterEach(disposeCardSessions)

describe('F137 Wheelbarrow Pusher', () => {
  const setup = (players: number, wood = 1) => cardSession({ players }, (player, state) => {
    player.occupationPlayed = [CARD_ID]
    stock(state, 'forest', { wood })
  })

  it.each(['wood', 'clay', 'reed', 'stone', 'food'] as const)('positive: with three players a space with one clay also gives one %s', good => {
    const session = setup(3)
    const response = pick(session, use(session, 'clay-pit'), { gained: { [good]: 1 } })
    const { clay, wood, reed, stone, food } = goodsOf(response)
    expect({ clay, wood, reed, stone, food }).toEqual({ clay: 1, wood: 0, reed: 0, stone: 0, food: 0, [good]: good === 'clay' ? 2 : 1 })
  })

  it('positive: with four players it gives one food and the chosen resource', () => {
    const session = setup(4)
    const response = pick(session, use(session, 'forest'), { gained: { stone: 1 } })
    expect(goodsOf(response)).toMatchObject({ wood: 1, stone: 1, food: 1 })
  })

  it('negative: two resources, or food, on the space give nothing', () => {
    expect(goodsOf(use(setup(4, 2), 'forest'))).toMatchObject({ wood: 2, food: 0 })
    expect(offersCard(use(setup(4, 2), 'fishing'), CARD_ID)).toBe(false)
  })
})
