import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, graze, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'F044_Haystack'
afterEach(disposeCardSessions)

describe('F044 Haystack', () => {
  const play = (sheep: number, round = 10) => playMinor(cardSession({ round }, player => {
    player.minorHand = [CARD_ID]
    player.resources.wood = 1
    graze(player, 'sheep', sheep)
  }), CARD_ID)

  it('positive: places three food on every remaining round space', () => {
    const response = play(7)
    expect(goodsOf(response).wood).toBe(0)
    expect(scheduled(response, CARD_ID)).toEqual([11, 12, 13, 14].map(round => [round, { food: 3 }]))
  })

  it('negative: six animals do not meet the prerequisite', () => {
    const response = play(6)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })

  it('negative: nothing is placed in the last round', () => {
    const response = play(7, 14)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })
})
