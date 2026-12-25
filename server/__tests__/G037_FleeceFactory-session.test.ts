import { afterEach, describe, expect, it } from 'vitest'
import { bonusPointsOn, cardSession, disposeCardSessions, endRound, goodsOf, graze } from './_helpers/single-card-session'

const CARD_ID = 'G037_FleeceFactory'
afterEach(disposeCardSessions)

describe('G037 Fleece Factory', () => {
  const harvest = (animal: 'sheep' | 'boar', count = 2, owner = 0) => endRound(cardSession({ round: 4 }, (player, state) => {
    player.minorPlayed = [CARD_ID]
    graze(state.players[owner]!, animal, count)
  }))

  it('positive: breeding sheep gives one bonus point', () => {
    const response = harvest('sheep')
    expect(goodsOf(response).sheep).toBe(3)
    expect(bonusPointsOn(response, CARD_ID)).toBe(1)
  })

  it('negative: breeding boar, a single sheep or an opponent\'s sheep gives no point', () => {
    const boar = harvest('boar')
    expect(goodsOf(boar).boar).toBe(3)
    expect(bonusPointsOn(boar, CARD_ID)).toBe(0)
    expect(bonusPointsOn(harvest('sheep', 1), CARD_ID)).toBe(0)
    expect(bonusPointsOn(harvest('sheep', 2, 1), CARD_ID)).toBe(0)
  })
})
