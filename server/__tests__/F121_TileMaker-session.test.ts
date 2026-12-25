import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'F121_TileMaker'
afterEach(disposeCardSessions)

describe('F121 Tile Maker', () => {
  const play = (round: number) => playOccupation(cardSession({ round }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)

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

  it('positive: every player with a clay house scores two points, others none', () => {
    const response = cardSession({ players: 3 }, (player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.players[1]!.houseType = 'clay'
      state.players[2]!.houseType = 'clay'
    }).getState()
    expect([0, 1, 2].map(seat => bonusScore(response, CARD_ID, seat))).toEqual([0, 2, 2])
  })
})
