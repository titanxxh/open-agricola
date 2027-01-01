import { afterEach, describe, expect, it } from 'vitest'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { offers, ok, pick } from './_helpers/single-card-session'

const CARD_ID = 'W086_MerchantsCrate'
const GOODS = ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'fruit'] as const
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W086 Merchants Crate: %s', (_name, options) => {
  const shop = (cider = 1) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.cider = cider
  }, options)

  it('positive: gives 1 building resource or crop of the player\'s choice', () => {
    const session = shop()
    const gained = changedGoods(session)
    for (const good of GOODS) {
      const offered = playFromHand(session, CARD_ID)
      expect(offers(offered).map(offer => offer.gained)).toEqual(GOODS.map(key => ({ [key]: 1 })))
      expectTurnEnd(pick(session, offered, { gained: { [good]: 1 } }))
      expect(gained()).toEqual({ cider: -1, [good]: 1 })
      ok(session.undoAction())
    }
  })

  it('asks again after undo and in a restored session', () => {
    const session = shop()
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), (entry, offered) => {
      expectTurnEnd(pick(entry, offered, { gained: { fruit: 1 } }))
      expect(farmer(entry)).toMatchObject({ minorPlayed: [CARD_ID], resources: { cider: 0, fruit: 1 } })
    })
  })

  it('negative: cannot be played without cider', () => {
    expect(canPlayFromHand(shop(0), CARD_ID)).toBe(false)
  })
})
