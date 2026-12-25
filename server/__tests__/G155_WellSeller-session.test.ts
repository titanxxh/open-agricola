import { afterEach, describe, expect, it } from 'vitest'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'G155_WellSeller'
afterEach(disposeCardSessions)

describe('G155 Well Seller', () => {
  const build = (seat: number, improvement: string) => playImprovement(cardSession({ players: 4, reveal: ['major-improvement'] }, (player, state) => {
    state.currentPlayerIndex = seat
    player.occupationPlayed = [CARD_ID]
    Object.assign(state.players[seat]!.resources, { wood: 1, stone: 3, clay: 2 })
  }), improvement, 'major-improvement', seat)

  it('positive: another player building the Well gives one wood and three stone', () => {
    const response = build(2, 'Major_Well')
    expect(response.state.players[2]!.improvements).toContain('Major_Well')
    expect(goodsOf(response)).toMatchObject({ wood: 1, stone: 3 })
  })

  it('negative: another improvement, or the owner\'s own Well, gives nothing', () => {
    expect(goodsOf(build(2, 'Major_Fireplace1'))).toMatchObject({ wood: 0, stone: 0 })
    const own = build(0, 'Major_Well')
    expect(own.state.players[0]!.improvements).toContain('Major_Well')
    expect(goodsOf(own)).toMatchObject({ wood: 0, stone: 0 })
  })
})
