import { afterEach, describe, expect, it } from 'vitest'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { waiting } from './_helpers/single-card-session'

const CARD_ID = 'W055_EmergencyOverflow'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W055 Emergency Overflow: %s', (_name, options) => {
  const shop = (everywhere = false) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    if (everywhere) player.canals = getCanalEdgesInReach(player, 40)
  }, options)

  it('positive: builds exactly 1 free canal and passes to the left', () => {
    const session = shop()
    const gained = changedGoods(session)
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), (entry, building) => {
      expect(waiting(building).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 1 } })
      expect(entry.commitSelectionChoice(0, { edges: [] }).ok).toBe(false)
      expect(entry.commitSelectionChoice(0, { edges: ['H-1-4', 'V-0-4'] }).ok).toBe(false)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4'], minorPlayed: [] })
      expect(farmer(entry, 1).minorHand).toContain(CARD_ID)
    })
    expect(gained()).toEqual({})
  })

  it('negative: cannot be played when no canal fits on the farm', () => {
    expect(canPlayFromHand(shop(), CARD_ID)).toBe(true)
    expect(canPlayFromHand(shop(true), CARD_ID)).toBe(false)
  })
})
