import { afterEach, describe, expect, it } from 'vitest'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { disposeIrrigationSessions, expectTurnEnd, farmer, irrigationGame } from './_helpers/irrigation-card-session'
import { endRound, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'W029_SeasonalFruit'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W029 Seasonal Fruit: %s', (_name, options) => {
  const shop = (round: number) => irrigationGame((state, player) => {
    state.round = round
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.wood = 1
  }, options)

  it('positive: puts 1 fruit 3 and 6 rounds ahead, and the player gets it at the start of the round', () => {
    const session = shop(1)
    const played = playFromHand(session, CARD_ID)
    expectTurnEnd(played)
    expect(scheduled(played, CARD_ID)).toEqual([[4, { fruit: 1 }], [7, { fruit: 1 }]])
    expect([2, 3, 4].map(() => endRound(session).state.players[0]!.resources.fruit)).toEqual([0, 0, 1])
    expect(scheduled(session.getState(), CARD_ID)).toEqual([[7, { fruit: 1 }]])
  })

  it('negative: puts nothing beyond round 14 and nothing without the card', () => {
    expect(scheduled(playFromHand(shop(8), CARD_ID), CARD_ID)).toEqual([[11, { fruit: 1 }], [14, { fruit: 1 }]])
    expect(scheduled(playFromHand(shop(9), CARD_ID), CARD_ID)).toEqual([[12, { fruit: 1 }]])
    const late = shop(12)
    expect(scheduled(playFromHand(late, CARD_ID), CARD_ID)).toEqual([])
    expect(farmer(late).minorPlayed).toEqual([CARD_ID])
  })
})
