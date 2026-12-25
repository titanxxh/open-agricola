import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, stackOn } from './_helpers/single-card-session'

const CARD_ID = 'G156_ExperiencedFarmer'
afterEach(disposeCardSessions)

describe('G156 Experienced Farmer', () => {
  const PILE = ['cattle', 'cattle', 'boar', 'sheep', 'vegetable', 'grain']
  const harvest = (fields: number[], round = 4) => endRound(cardSession({ players: 4, round }, (player, state) => {
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: [...PILE] } }
    fields.forEach((count, seat) => {
      state.players[seat]!.fields = Array.from({ length: count }, (_, row) => field(row, 1))
      state.players[seat]!.resources.food = 10
    })
  }))

  it('positive: playing it builds the pile', () => {
    const response = playOccupation(cardSession({ players: 4 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(stackOn(response, CARD_ID)).toEqual(PILE)
  })

  it('positive: alone with the most fields the harvest gives the top good', () => {
    const response = harvest([3, 2, 1, 0])
    expect(goodsOf(response).grain).toBe(1)
    expect(stackOn(response, CARD_ID)).toEqual(PILE.slice(0, 5))
  })

  it('negative: a tie, or a round without a harvest, gives nothing', () => {
    expect(stackOn(harvest([2, 2, 0, 0]), CARD_ID)).toEqual(PILE)
    expect(stackOn(harvest([0, 0, 0, 0]), CARD_ID)).toEqual(PILE)
    expect(stackOn(harvest([3, 2, 1, 0], 2), CARD_ID)).toEqual(PILE)
  })
})
