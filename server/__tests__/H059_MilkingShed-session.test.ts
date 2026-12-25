import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf, graze } from './_helpers/single-card-session'

const CARD_ID = 'H059_MilkingShed'
afterEach(disposeCardSessions)

describe('H059 Milking Shed', () => {
  const harvest = (own: number, other: number, animal: 'sheep' | 'cattle', round = 4) => goodsOf(endRound(cardSession({ round }, (player, state) => {
    player.minorPlayed = [CARD_ID]
    graze(player, 'sheep', own)
    graze(state.players[1]!, animal, other)
    for (const entry of state.players) entry.resources.food = 10
  }))).food

  it.each([
    { own: 3, other: 2, animal: 'sheep' as const, food: 1 },
    { own: 5, other: 3, animal: 'cattle' as const, food: 2 },
    { own: 4, other: 6, animal: 'cattle' as const, food: 2 },
  ])('positive: $own own sheep and $other $animal of an opponent give $food food', ({ own, other, animal, food }) => {
    expect(harvest(own, other, animal)).toBe(6 + food)
  })

  it('negative: four sheep and two cattle, or a round without a harvest, give nothing', () => {
    expect(harvest(4, 2, 'cattle')).toBe(6)
    expect(harvest(3, 2, 'sheep', 3)).toBe(10)
  })
})
