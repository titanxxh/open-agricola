import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'G072_MyCabbage'
afterEach(disposeCardSessions)

describe('G072 My Cabbage', () => {
  const play = (improvements: string[], round = 5) => playMinor(cardSession({ round }, player => {
    player.minorHand = [CARD_ID]
    player.improvements = improvements
    player.resources.clay = 1
  }), CARD_ID)

  it('positive: places one vegetable on each of the next two round spaces', () => {
    const response = play(['Major_Pottery'])
    expect(goodsOf(response)).toMatchObject({ clay: 0, vegetable: 0 })
    expect(scheduled(response, CARD_ID)).toEqual([[6, { vegetable: 1 }], [7, { vegetable: 1 }]])
  })

  it('positive: in round 13 only one space remains', () => {
    expect(scheduled(play(['Major_Pottery'], 13), CARD_ID)).toEqual([[14, { vegetable: 1 }]])
  })

  it('negative: another major improvement does not meet the prerequisite', () => {
    const response = play(['Major_Joinery'])
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })
})
