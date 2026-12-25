import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, bake, cardSession, disposeCardSessions, goodsOf, offersCard, skip } from './_helpers/single-card-session'

const CARD_ID = 'H139_BreadSeller'
afterEach(disposeCardSessions)

describe('H139 Bread Seller', () => {
  const play = (grain: number) => {
    const session = cardSession({ players: 3 }, player => {
      player.occupationHand = [CARD_ID]
      player.resources.grain = grain
    })
    return { session, response: playOccupation(session, CARD_ID) }
  }
  const baking = (seat: number) => bake(cardSession({ players: 3, reveal: ['grain-utilization'] }, (player, state) => {
    state.currentPlayerIndex = seat
    player.occupationPlayed = [CARD_ID]
    state.players[seat]!.minorPlayed = ['G057_MasterOven']
    state.players[seat]!.resources.grain = 2
  }), { G057_MasterOven: 2 }, seat)

  it('positive: playing it sells exactly one grain for five food', () => {
    const { session, response } = play(2)
    expect(goodsOf(accept(session, response))).toMatchObject({ grain: 1, food: 5 })
  })

  it('positive: every baked bread gives the owner one food, whoever bakes', () => {
    const opponent = baking(1)
    expect([0, 1].map(seat => goodsOf(opponent, seat).food)).toEqual([2, 10])
    expect(goodsOf(baking(0)).food).toBe(12)
  })

  it('negative: declining, or no grain, sells nothing', () => {
    const { session, response } = play(1)
    expect(goodsOf(skip(session, response))).toMatchObject({ grain: 1, food: 0 })
    expect(offersCard(play(0).response, CARD_ID)).toBe(false)
  })
})
