import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, stock } from './_helpers/single-card-session'

const CARD_ID = 'W091_LiquidBribe'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W091 Liquid Bribe: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it.each([['forest', 'wood'], ['clay-pit', 'clay'], ['reed-bank', 'reed']] as const)('positive: 1 cider for 2 more of the resource of %s', (spaceId, good) => {
    const session = farm(state => stock(state, spaceId, { [good]: 3 }))
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, spaceId), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expectTurnEnd(accept(entry, offered))
      expect(farmer(entry).resources).toMatchObject({ [good]: 5, cider: 0 })
      expect(space(entry.state, spaceId).resources[good]).toBe(0)
    })
  })

  it('negative: no offer without cider, for food or for two types of building resources', () => {
    expectTurnEnd(ok(farm((state, player) => { player.resources.cider = 0; stock(state, 'forest', { wood: 3 }) }).takeAction(0, 'forest')))
    expectTurnEnd(ok(farm(state => stock(state, 'fishing', { food: 3 })).takeAction(0, 'fishing')))
    expectTurnEnd(ok(farm(state => stock(state, 'forest', { wood: 3, stone: 1 })).takeAction(0, 'forest')))
  })

  it('negative: declining keeps the cider, and another player gets no offer', () => {
    const session = farm(state => stock(state, 'forest', { wood: 3 }))
    expectTurnEnd(skip(session, ok(session.takeAction(0, 'forest'))))
    expect(farmer(session).resources).toMatchObject({ wood: 3, cider: 1 })
    expectTurnEnd(ok(farm(state => { state.currentPlayerIndex = 1; stock(state, 'forest', { wood: 3 }) }).takeAction(1, 'forest')))
  })

  it('negative: cannot be played without a major improvement', () => {
    const hand = (improvements: string[]) => irrigationGame((_state, player) => {
      Object.assign(player, { improvements, minorHand: [CARD_ID, '__test_placeholder__'] })
    }, options)
    expect(canPlayFromHand(hand([]), CARD_ID)).toBe(false)
    expect(canPlayFromHand(hand(['Major_Well']), CARD_ID)).toBe(true)
  })
})
