import { afterEach, describe, expect, it } from 'vitest'
import { canalsForLevel, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { disposeIrrigationSessions, expectTurnEnd, irrigationGame } from './_helpers/irrigation-card-session'
import { endRound, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'W045_RiversideGranary'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W045 Riverside Granary: %s', (_name, options) => {
  const shop = (canals: string[], round = 1) => irrigationGame((state, player) => {
    state.round = round
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.wood = 1
    player.canals = canals
    state.players[1]!.canals = ['H-1-4', 'H-2-4']
  }, options)

  it('positive: puts 1 food on as many of the next rounds as the player has canals', () => {
    const session = shop(canalsForLevel(4))
    const played = playFromHand(session, CARD_ID)
    expectTurnEnd(played)
    expect(scheduled(played, CARD_ID)).toEqual([[2, { food: 1 }], [3, { food: 1 }], [4, { food: 1 }]])
    const { food } = session.state.players[0]!.resources
    expect(endRound(session).state.players[0]!.resources.food).toBe(food + 1)
    expect(scheduled(session.getState(), CARD_ID)).toEqual([[3, { food: 1 }], [4, { food: 1 }]])
  })

  it('negative: the river and the canals of another player give nothing, and round 14 is the last', () => {
    expect(scheduled(playFromHand(shop([]), CARD_ID), CARD_ID)).toEqual([])
    expect(scheduled(playFromHand(shop(canalsForLevel(4), 13), CARD_ID), CARD_ID)).toEqual([[14, { food: 1 }]])
  })
})
