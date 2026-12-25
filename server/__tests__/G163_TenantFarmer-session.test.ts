import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'G163_TenantFarmer'
afterEach(disposeCardSessions)

describe('G163 Tenant Farmer', () => {
  const nextRound = (food: number[]) => goodsOf(endRound(cardSession({ players: 4 }, (player, state) => {
    player.occupationPlayed = [CARD_ID]
    food.forEach((amount, seat) => { state.players[seat]!.resources.food = amount })
  }))).wood

  it.each([[[0, 1, 2, 3]], [[1, 1, 4, 5]]])('positive: with food %j nobody has less, so the owner gets one wood', food => {
    expect(nextRound(food)).toBe(1)
  })

  it('negative: another player with less food prevents the wood', () => {
    expect(nextRound([2, 1, 3, 3])).toBe(0)
  })
})
