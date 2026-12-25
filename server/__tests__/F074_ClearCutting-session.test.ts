import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, select, use } from './_helpers/single-card-session'

const CARD_ID = 'F074_ClearCutting'
afterEach(disposeCardSessions)

describe('F074 Clear Cutting', () => {
  const plow = (seat: number, inPlay = true) => {
    const session = cardSession({}, (player, state) => {
      state.currentPlayerIndex = seat
      player[inPlay ? 'minorPlayed' : 'minorHand'] = [CARD_ID]
    })
    return select(session, use(session, 'farmland', seat), { tile: { row: 0, col: 1 } })
  }

  it('positive: plowing one field gives one wood', () => {
    const response = plow(0)
    expect(response.state.players[0]!.fields).toHaveLength(1)
    expect(goodsOf(response).wood).toBe(1)
  })

  it('negative: an opponent\'s plowing, or the card in hand, gives nothing', () => {
    const opponent = plow(1)
    expect([0, 1].map(seat => goodsOf(opponent, seat).wood)).toEqual([0, 0])
    expect(goodsOf(plow(0, false)).wood).toBe(0)
  })
})
