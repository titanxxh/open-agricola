import { afterEach, describe, expect, it } from 'vitest'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W077_AnchoringPegs'
const CANALS = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1']
const IMPROVEMENTS = ['Major_Well', 'Major_Joinery', 'Major_Pottery', 'Major_BasketmakersWorkshop']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W077 Anchoring Pegs: %s', (_name, options) => {
  const shop = (unused: number, improvements = IMPROVEMENTS) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.improvements = improvements
    const rooms = player.roomTiles.map(positionKey)
    player.fields = getFarmyardTilePositions(player).filter(tile => !rooms.includes(positionKey(tile)))
      .slice(unused).map(tile => ({ ...tile, stacks: [] }))
  }, options)

  it.each([[3, 3], [4, 2], [5, 1]])('positive: with %i unused spaces the player may build up to %i free canals', (unused, max) => {
    const session = shop(unused)
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: max } })
      expect(entry.commitSelectionChoice(0, { edges: CANALS.slice(0, max + 1) }).ok).toBe(false)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: CANALS.slice(0, max) }))
      expect(farmer(entry).canals).toHaveLength(max)
    })
  })

  it('negative: another number of unused spaces or declining builds nothing', () => {
    for (const unused of [0, 2, 6, 13]) expectTurnEnd(playFromHand(shop(unused), CARD_ID))
    const declined = shop(3)
    expectTurnEnd(skip(declined, playFromHand(declined, CARD_ID)))
    expect(farmer(declined)).toMatchObject({ canals: [], minorPlayed: [CARD_ID] })
  })

  it('needs 4 improvements to be played', () => {
    expect(canPlayFromHand(shop(3), CARD_ID)).toBe(true)
    expect(canPlayFromHand(shop(3, IMPROVEMENTS.slice(1)), CARD_ID)).toBe(false)
  })
})
