import { afterEach, describe, expect, it } from 'vitest'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W046_HollowedLogs'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W046 Hollowed Logs: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it('positive: 1 wood goes back to the space for 1 canal', () => {
    const session = farm(state => stock(state, 'forest', { wood: 3 }))
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'forest'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: 1 } })
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4'], resources: { wood: 2, food: 20 } })
      expect(space(entry.state, 'forest').resources.wood).toBe(1)
    })
  })

  it('negative: declining, another space, another player and a full farm change nothing', () => {
    const declined = farm(state => stock(state, 'forest', { wood: 3 }))
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'forest'))))
    expect(farmer(declined)).toMatchObject({ canals: [], resources: { wood: 3 } })
    expectTurnEnd(ok(farm((state, player) => { player.resources.wood = 2; stock(state, 'clay-pit', { clay: 3 }) }).takeAction(0, 'clay-pit')))
    expectTurnEnd(ok(farm(state => { state.currentPlayerIndex = 1; stock(state, 'forest', { wood: 3 }) }).takeAction(1, 'forest')))
    expectTurnEnd(ok(farm((state, player) => {
      stock(state, 'forest', { wood: 3 })
      player.canals = getCanalEdgesInReach(player, 40)
    }).takeAction(0, 'forest')))
  })

  it('negative: cannot be played with 1 occupation', () => {
    const hand = (occupations: string[]) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = occupations
    }, options)
    expect(canPlayFromHand(hand(['__a__']), CARD_ID)).toBe(false)
    expect(canPlayFromHand(hand(['__a__', '__b__']), CARD_ID)).toBe(true)
  })
})
