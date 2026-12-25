import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, goodsOf, graze, settle } from './_helpers/single-card-session'

const CARD_ID = 'H159_Weaver'
afterEach(disposeCardSessions)

describe('H159 Weaver', () => {
  const nextRound = (sheep: number, inPlay = true) => goodsOf(endRound(cardSession({ players: 4 }, player => {
    player[inPlay ? 'occupationPlayed' : 'occupationHand'] = [CARD_ID]
    graze(player, 'sheep', sheep)
  }))).food

  it('positive: playing it gives one sheep', () => {
    const session = cardSession({ players: 4 }, player => { player.occupationHand = [CARD_ID] })
    expect(goodsOf(settle(session, playOccupation(session, CARD_ID))).sheep).toBe(1)
  })

  it('positive: two sheep give one food at the start of the work phase', () => {
    expect(nextRound(2)).toBe(1)
    expect(nextRound(4)).toBe(1)
  })

  it('negative: one sheep, or the card in hand, gives nothing', () => {
    expect(nextRound(1)).toBe(0)
    expect(nextRound(2, false)).toBe(0)
  })
})
