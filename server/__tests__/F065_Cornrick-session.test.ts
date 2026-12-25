import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, goodsOf, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'F065_Cornrick'
afterEach(disposeCardSessions)

describe('F065 Cornrick', () => {
  const play = (round: number, fields = 1) => playMinor(cardSession({ round }, player => {
    player.minorHand = [CARD_ID]
    player.fields = [field(2, 4)].slice(0, fields)
    player.resources.food = 1
  }), CARD_ID)

  it.each([
    { round: 3, rounds: [7, 9] },
    { round: 7, rounds: [9] },
  ])('positive: in round $round it places grain on the spaces of rounds $rounds', ({ round, rounds }) => {
    const response = play(round)
    expect(scheduled(response, CARD_ID)).toEqual(rounds.map(entry => [entry, { grain: 1 }]))
    expect(goodsOf(response)).toMatchObject({ food: 0, grain: 0 })
  })

  it('negative: from round 9 on nothing is placed', () => {
    const response = play(9)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })

  it('negative: without a field the card stays in hand', () => {
    expect(play(3, 0).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
