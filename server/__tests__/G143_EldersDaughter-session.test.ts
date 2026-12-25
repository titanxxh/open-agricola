import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'G143_EldersDaughter'
afterEach(disposeCardSessions)

describe('G143 Elders Daughter', () => {
  const play = (round: number) => playOccupation(cardSession({ round, players: 3 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)

  it.each([
    { round: 5, amount: 4 },
    { round: 8, amount: 3 },
    { round: 11, amount: 2 },
    { round: 13, amount: 1 },
  ])('positive: played in round $round it gives $amount clay', ({ round, amount }) => {
    expect(goodsOf(play(round)).clay).toBe(amount)
  })

  it('negative: played in round 14 it gives nothing', () => {
    expect(goodsOf(play(14)).clay).toBe(0)
  })

  it('positive: every player tied for the most major improvements scores three points, others none', () => {
    const response = cardSession({ players: 3 }, (player, state) => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['F059_BakedPotatoes', 'F057_WormBait']
      state.players[1]!.improvements = ['Major_Fireplace1']
      state.players[2]!.improvements = ['Major_Fireplace2']
    }).getState()
    expect([0, 1, 2].map(seat => bonusScore(response, CARD_ID, seat))).toEqual([0, 3, 3])
  })
})
