import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  canPlayFromHand, changedGoods, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, follow,
  irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W128_IrrigationContract'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W128 Irrigation Contract: %s', (_name, options) => {
  const shop = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'major-improvement')
    player.minorPlayed = [CARD_ID]
    player.minorHand = ['A012_DrinkingTrough', '__test_placeholder__']
    player.resources.clay = 5
    configure(state, player)
  }, options)
  const buy = (session: ReturnType<typeof shop>, cardId: string) =>
    follow(session, ok(session.takeAction(0, 'major-improvement')), cardId)

  it('positive: a minor improvement on Major Improvement gives 1 food and 1 free canal', () => {
    const session = shop()
    expectSameAfterUndoAndRestore(session, () => buy(session, 'A012_DrinkingTrough'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(farmer(entry).resources).toMatchObject({ food: 21, clay: 4 })
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: 1 } })
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry).canals).toEqual(['H-1-4'])
    })
  })

  it('positive: answers each of the 2 minor improvements that H096_TravelingSalesman plays there', () => {
    const session = shop((_state, player) => {
      player.occupationPlayed = ['H096_TravelingSalesman']
      player.minorHand = ['A012_DrinkingTrough', 'B059_FoodChest', '__test_placeholder__']
      Object.assign(player.resources, { clay: 1, wood: 1 })
    })
    const gained = changedGoods(session)
    const first = follow(session, session.takeAction(0, 'major-improvement'), 'H096_TravelingSalesman', 'A012_DrinkingTrough')
    expectOffer(first, CARD_ID)
    const second = skip(session, first)
    expectOffer(second, CARD_ID)
    expectTurnEnd(skip(session, second))
    expect(farmer(session).minorPlayed).toEqual([CARD_ID, 'A012_DrinkingTrough', 'B059_FoodChest'])
    expect(gained()).toEqual({ clay: -1, wood: -1, food: 1 + 1 + 4 })
  })

  it('positive: the canal is optional, the food is not', () => {
    const session = shop()
    const gained = changedGoods(session)
    expectTurnEnd(skip(session, buy(session, 'A012_DrinkingTrough')))
    expect(gained()).toEqual({ food: 1, clay: -1 })
  })

  it('negative: nothing for a major improvement, on another space or for another player', () => {
    const major = shop()
    const gained = changedGoods(major)
    expectTurnEnd(buy(major, 'Major_Fireplace1'))
    expect(gained()).toEqual({ clay: -2 })
    const elsewhere = shop()
    expectTurnEnd(playFromHand(elsewhere, 'A012_DrinkingTrough'))
    expect(farmer(elsewhere)).toMatchObject({ minorPlayed: [CARD_ID, 'A012_DrinkingTrough'], resources: { food: 20 } })
    const other = shop(state => {
      state.currentPlayerIndex = 1
      state.players[1]!.minorHand = ['A035_Lunchtime', 'A012_DrinkingTrough']
      state.players[1]!.resources.clay = 1
    })
    expectTurnEnd(other.takeAction(1, 'major-improvement'))
    expect(farmer(other, 1).minorPlayed).toEqual(['A012_DrinkingTrough'])
    expect(farmer(other).resources.food).toBe(20)
  })

  it('needs 1 major improvement to be played', () => {
    const hand = (improvements: string[]) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.improvements = improvements
      player.resources.wood = 1
    }, options)
    expect(canPlayFromHand(hand(['Major_Fireplace1']), CARD_ID)).toBe(true)
    expect(canPlayFromHand(hand([]), CARD_ID)).toBe(false)
  })
})
