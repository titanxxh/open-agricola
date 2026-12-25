import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, goodsOf, playMinor, select } from './_helpers/single-card-session'

const CARD_ID = 'G139_JuniorPartner'
const PASSING = 'F005_AbandonedWillow'
afterEach(disposeCardSessions)

describe('G139 Junior Partner', () => {
  const play = (minor: string, seat: number) => {
    const session = cardSession({ players: 3 }, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      state.players[seat]!.minorHand = [minor]
      state.players[seat]!.fields = [field(2, 4)]
    })
    const response = playMinor(session, minor, seat)
    return minor === PASSING ? select(session, response, { positions: [{ row: 2, col: 4 }] }) : response
  }

  it.each([0, 1])('positive: a passing minor improvement played by seat %s gives the owner two food', seat => {
    const response = play(PASSING, seat)
    expect(goodsOf(response, seat).wood).toBe(4)
    expect([0, 1, 2].map(index => goodsOf(response, index).food)).toEqual([2, 0, 0])
  })

  it.each([0, 1])('negative: a kept minor improvement played by seat %s gives nothing', seat => {
    const response = play('F059_BakedPotatoes', seat)
    expect(response.state.players[seat]!.minorPlayed).toContain('F059_BakedPotatoes')
    expect(goodsOf(response).food).toBe(0)
  })
})
