import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState, Resource } from '../../shared/contract/types'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'

const CARD_ID = 'W031_StoneBarge'
const TO_THE_HOUSE = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1', 'V-1-1', 'V-2-1']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W031 Stone Barge: %s', (_name, options) => {
  const shop = (canals = TO_THE_HOUSE, goods: Partial<Resource> = {}, configure: (player: PlayerState) => void = () => {}) =>
    irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      Object.assign(player.resources, { clay: 5, stone: 2, reed: 1, ...goods })
      player.canals = canals
      configure(player)
    }, options)

  it('positive: renovates the wooden house directly to stone for the usual cost', () => {
    const session = shop()
    const gained = changedGoods(session)
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(farmer(session)).toMatchObject({ houseType: 'stone', minorPlayed: [CARD_ID] })
    expect(gained()).toEqual({ stone: -2, reed: -1 })
  })

  it('positive: the river counts as a canal', () => {
    const session = shop([], {}, player => { player.roomTiles = [at(0, 4), at(1, 4)] })
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(farmer(session).houseType).toBe('stone')
  })

  it('positive: comes back after undo', () => {
    const session = shop()
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), entry => {
      expect(farmer(entry).houseType).toBe('stone')
    })
    expect(farmer(session)).toMatchObject({ houseType: 'wood', minorHand: [CARD_ID, '__test_placeholder__'] })
  })

  it('positive: uses the discount of another card', () => {
    const session = shop(TO_THE_HOUSE, { stone: 2, reed: 0 }, player => { player.minorPlayed = ['C014_StrawThatchedRoof'] })
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(farmer(session)).toMatchObject({ houseType: 'stone', resources: { stone: 0, reed: 0 } })
  })

  it('negative: cannot be played with 1 canal, another house, or without the renovation cost', () => {
    for (const session of [
      shop(TO_THE_HOUSE.slice(0, 5)), shop([]),
      shop(TO_THE_HOUSE, {}, player => { player.houseType = 'clay' }),
      shop(TO_THE_HOUSE, { stone: 1 }), shop(TO_THE_HOUSE, { reed: 0 }),
    ]) expect(canPlayFromHand(session, CARD_ID)).toBe(false)
  })
})
