import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'H046_MarketWell'
afterEach(disposeCardSessions)

describe('H046 Market Well', () => {
  const play = (round: number, stone = 3) => playMinor(cardSession({ round }, player => {
    player.minorHand = [CARD_ID]
    player.resources.stone = stone
  }), CARD_ID)

  it.each([
    { round: 3, rounds: [5, 6, 7, 8, 9, 10] },
    { round: 10, rounds: [12, 13, 14] },
  ])('positive: in round $round it places one food on the spaces of rounds $rounds', ({ round, rounds }) => {
    const response = play(round)
    expect(goodsOf(response).stone).toBe(0)
    expect(scheduled(response, CARD_ID)).toEqual(rounds.map(entry => [entry, { food: 1 }]))
  })

  it('negative: in round 13 only the skipped space remains, and two stone cannot pay', () => {
    expect(scheduled(play(13), CARD_ID)).toEqual([])
    expect(play(3, 2).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
