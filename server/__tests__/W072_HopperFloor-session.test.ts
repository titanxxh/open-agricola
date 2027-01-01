import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { irrigationVariants, ownMill, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { ok, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W072_HopperFloor'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W072 Hopper Floor: %s', (_name, options) => {
  const GOODS = { wood: 1, clay: 1, reed: 1, stone: 1, grain: 1, vegetable: 1, fruit: 1 }
  const floor = (counters: Record<string, number>, configure: (state: GameState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.cardStates[CARD_ID] = { counters }
    stock(state, 'clay-pit', { clay: 1 })
    ownMill(state, 1, 'Pug', 'clay-pit')
    configure(state)
  }, options)

  it('positive: takes 1 of each building resource and crop when played', () => {
    const session = irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.stableTiles = [at(1, 2)]
    }, options)
    const gained = changedGoods(session)
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(farmer(session).cardStates[CARD_ID]?.counters).toEqual(GOODS)
    expect(gained()).toEqual({})
  })

  it('positive: each use of a mill space gives 1 good of the player\'s choice from the card', () => {
    const session = floor({ ...GOODS, clay: 0 })
    const before = { ...farmer(session).resources }
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'clay-pit'), (entry, offered) => {
      const options = waiting(offered).request.options ?? []
      expect(options.map(({ effectPreview }) => effectPreview?.kind === 'resourceMovement' ? Object.keys(effectPreview.resources).join() : '?'))
        .toEqual(['wood', 'reed', 'stone', 'grain', 'vegetable', 'fruit'])
      expectTurnEnd(entry.resolveChoice(0, options[5]!.value))
      expect(farmer(entry).resources).toMatchObject({ fruit: (before.fruit ?? 0) + 1, clay: before.clay + 1 })
      expect(farmer(entry).cardStates[CARD_ID]?.counters).toMatchObject({ fruit: 0, wood: 1 })
    })
  })

  it('positive: the last good comes without a choice, then the card is empty', () => {
    const last = floor({ stone: 1 })
    const gained = changedGoods(last)
    expectTurnEnd(ok(last.takeAction(0, 'clay-pit')))
    expect(gained()).toEqual({ clay: 1, stone: 1 })
    expectTurnEnd(ok(floor({ stone: 0 }).takeAction(0, 'clay-pit')))
  })

  it('negative: a space without a mill and another player take nothing', () => {
    expectTurnEnd(ok(floor({ ...GOODS }).takeAction(0, 'day-laborer')))
    const other = floor({ ...GOODS }, state => { state.currentPlayerIndex = 1 })
    expectTurnEnd(ok(other.takeAction(1, 'clay-pit')))
    expect(farmer(other).cardStates[CARD_ID]?.counters).toEqual(GOODS)
  })

  it('negative: cannot be played without a stable', () => {
    expect(canPlayFromHand(irrigationGame((_state, player) => { player.minorHand = [CARD_ID, '__test_placeholder__'] }, options), CARD_ID)).toBe(false)
  })
})
