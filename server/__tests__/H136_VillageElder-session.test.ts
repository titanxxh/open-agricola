import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'H136_VillageElder'
afterEach(disposeCardSessions)

describe('H136 Village Elder', () => {
  const play = (round: number) => playOccupation(cardSession({ round, players: 3 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)

  it.each([
    { round: 5, amount: 4 },
    { round: 8, amount: 3 },
    { round: 11, amount: 2 },
    { round: 13, amount: 1 },
  ])('positive: played in round $round it gives $amount wood', ({ round, amount }) => {
    expect(goodsOf(play(round)).wood).toBe(amount)
  })

  it('negative: played in round 14 it gives nothing', () => {
    expect(goodsOf(play(14)).wood).toBe(0)
  })

  it('positive: every player tied for the most improvements scores three points, others none', () => {
    const response = cardSession({ players: 3 }, (player, state) => {
      player.occupationPlayed = [CARD_ID, 'F099_Glutton']
      state.players[1]!.minorPlayed = ['F059_BakedPotatoes']
      state.players[2]!.improvements = ['Major_Fireplace1']
    }).getState()
    expect([0, 1, 2].map(seat => bonusScore(response, CARD_ID, seat))).toEqual([0, 3, 3])
  })
})
