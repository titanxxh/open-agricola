import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, changedGoods, disposeIrrigationSessions, goodsFrom, irrigationGame, startNextRound,
} from './_helpers/irrigation-card-session'

const CARD_ID = 'W129_VillageWelfare'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W129 Village Welfare: %s', (_name, options) => {
  const house = (round: number, configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(player)
    enterHarvestRound(state, round - 1)
  }, options)

  it('positive: gives 4 goods at the start of round 9', () => {
    const session = house(9)
    const gained = changedGoods(session)
    expect(startNextRound(session)).toMatchObject({ interaction: { stateId: 'idle' }, state: { round: 9 } })
    expect(gained()).toEqual({ grain: 1, vegetable: 1, fruit: 1, cider: 1 })
  })

  it.each<[string, number, (player: PlayerState) => void]>([
    ['in another round', 10, () => {}],
    ['in a clay house', 9, player => { player.houseType = 'clay' }],
    ['with 3 rooms', 9, player => { player.rooms = 3 }],
  ])('negative: nothing %s', (_case, round, configure) => {
    const session = house(round, configure)
    startNextRound(session)
    expect(session.state.round).toBe(round)
    expect(goodsFrom(session, CARD_ID)).toEqual([])
  })

  it('can be played in round 8, but not later', () => {
    const shop = (round: number) => irrigationGame((state, player) => {
      state.round = round
      player.minorHand = [CARD_ID, '__test_placeholder__']
    }, options)
    expect([8, 9].map(round => canPlayFromHand(shop(round), CARD_ID))).toEqual([true, false])
  })
})
