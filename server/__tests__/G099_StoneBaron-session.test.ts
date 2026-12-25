import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'G099_StoneBaron'
afterEach(disposeCardSessions)

describe('G099 Stone Baron', () => {
  const play = (round: number) => playOccupation(cardSession({ round }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)

  it.each([
    { round: 5, amount: 2 },
    { round: 8, amount: 1 },
  ])('positive: played in round $round it gives $amount stone', ({ round, amount }) => {
    expect(goodsOf(play(round)).stone).toBe(amount)
  })

  it('negative: played in round 9 it gives nothing', () => {
    expect(goodsOf(play(9)).stone).toBe(0)
  })

  it('positive: every player with a stone house scores two points, others none', () => {
    const response = cardSession({ players: 3 }, (player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.players[1]!.houseType = 'stone'
      state.players[2]!.houseType = 'stone'
    }).getState()
    expect([0, 1, 2].map(seat => bonusScore(response, CARD_ID, seat))).toEqual([0, 2, 2])
  })
})
