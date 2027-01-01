import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants, ownMill, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, changedGoods, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, skip } from './_helpers/single-card-session'

const CARD_ID = 'W070_MillExtension'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W070 Mill Extension: %s', (_name, options) => {
  const shop = (stone = 1) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.stone = stone
  }, options)

  it('positive: offers 1 free canal when played, and undo and restore keep the offer', () => {
    const session = shop()
    const gained = changedGoods(session)
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      accept(entry, offered)
      expect(entry.commitSelectionChoice(0, { edges: ['H-1-4', 'V-0-4'] }).ok).toBe(false)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry).canals).toEqual(['H-1-4'])
    })
    skip(session, playFromHand(session, CARD_ID))
    expect(farmer(session).canals).toEqual([])
    expect(gained()).toEqual({ stone: -1 })
  })

  const score = (configure: (player: PlayerState) => void, seat = 0) => bonusScore(irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.roomTiles = [at(0, 3), at(0, 2)]
    ownMill(state, seat, 'Pug', 'clay-pit')
    configure(player)
  }, options).getState(), CARD_ID)

  it('positive: scores 3 points with a mill beside the house, whatever the number of mills', () => {
    expect(score(() => {})).toBe(3)
    expect(score(player => {
      player.canals = ['H-1-4', 'H-1-3']
      player.mills!.push({ cardId: 'Major_Irrigation_FiberMill', ...at(1, 3) })
    })).toBe(3)
  })

  it('negative: scores nothing without a mill beside the house', () => {
    expect(score(player => { player.roomTiles = [at(0, 2), at(0, 1)] })).toBe(0)
    expect(score(player => { player.roomTiles = [at(1, 3), at(1, 2)] })).toBe(0)
    expect(score(() => {}, 1)).toBe(0)
    expect(canPlayFromHand(shop(0), CARD_ID)).toBe(false)
  })
})
