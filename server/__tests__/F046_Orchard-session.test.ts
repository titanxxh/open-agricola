import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'F046_Orchard'
afterEach(disposeCardSessions)

describe('F046 Orchard', () => {
  const play = (planted: number, round = 5) => playMinor(cardSession({ round }, player => {
    player.minorHand = [CARD_ID]
    player.fields = [0, 1, 2].map(row => field(row, 1, row < planted ? 'grain' : undefined))
  }), CARD_ID)

  it('positive: places one food for each planted field, not for empty ones', () => {
    expect(scheduled(play(2), CARD_ID)).toEqual([[6, { food: 1 }], [7, { food: 1 }]])
  })

  it('positive: stops at the last round space', () => {
    expect(scheduled(play(3, 13), CARD_ID)).toEqual([[14, { food: 1 }]])
  })

  it('negative: without a planted field the card stays in hand', () => {
    const response = play(0)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })
})
