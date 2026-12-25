import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'F045_UndisturbedPond'
afterEach(disposeCardSessions)

describe('F045 Undisturbed Pond', () => {
  const play = (round: number, occupations: string[] = []) => playMinor(cardSession({ round }, player => {
    player.minorHand = [CARD_ID]
    player.occupationPlayed = occupations
  }), CARD_ID)

  it.each([
    { round: 4, rounds: [5, 6, 7] },
    { round: 11, rounds: [12, 13, 14] },
  ])('positive: in round $round it places one food on the spaces of rounds $rounds', ({ round, rounds }) => {
    expect(scheduled(play(round), CARD_ID)).toEqual(rounds.map(entry => [entry, { food: 1 }]))
  })

  it('negative: without completed rounds nothing is placed', () => {
    const response = play(1)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })

  it('negative: an occupation in play blocks the card', () => {
    expect(play(4, ['F106_Architect']).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
