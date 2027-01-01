import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, follow, irrigationGame,
} from './_helpers/irrigation-card-session'
import { ok } from './_helpers/single-card-session'

const CARD_ID = 'W095_BuildersRation'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)("W095 Builder's Ration: %s", (_name, options) => {
  const shop = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'major-improvement')
    player.minorPlayed = [CARD_ID]
    player.minorHand = ['A012_DrinkingTrough', '__test_placeholder__']
    player.resources.clay = 5
    configure(state, player)
  }, options)
  const buy = (session: ReturnType<typeof shop>, cardId: string, seat = 0) => follow(session, ok(session.takeAction(seat, 'major-improvement')), cardId)

  it('positive: gives 1 cider for each major improvement', () => {
    const session = shop()
    const gained = changedGoods(session)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'major-improvement'), (entry, offered) => {
      const change = changedGoods(entry)
      expectTurnEnd(follow(entry, offered, 'Major_Fireplace1'))
      expect(change()).toEqual({ clay: -2, cider: 1 })
    })
    expect(gained()).toEqual({})
  })

  it.each([['W080_FeastOven', []], ['A060_OrientalFireplace', ['Major_Fireplace1']]])('positive: %s is a major improvement as well', (cardId, improvements) => {
    const session = shop((_state, player) => {
      player.minorHand = [cardId, '__test_placeholder__']
      player.improvements = [...improvements]
      player.resources.clay = 9
    })
    const gained = changedGoods(session)
    buy(session, cardId)
    expect(farmer(session).minorPlayed).toContain(cardId)
    expect(gained()).toMatchObject({ cider: 1 })
  })

  it('negative: nothing for a minor improvement or for the major of another player', () => {
    const minor = shop()
    const gained = changedGoods(minor)
    expectTurnEnd(buy(minor, 'A012_DrinkingTrough'))
    expect(gained()).toEqual({ clay: -1 })
    const other = shop(state => { state.currentPlayerIndex = 1; state.players[1]!.resources.clay = 2 })
    const goods = [changedGoods(other), changedGoods(other, 1)]
    expectTurnEnd(buy(other, 'Major_Fireplace1', 1))
    expect(goods.map(change => change())).toEqual([{}, { clay: -2 }])
  })
})
