import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  canPlayFromHand, changedGoods, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, bake, field, ok, skip } from './_helpers/single-card-session'

const CARD_ID = 'W027_FruitBread'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W027 Fruit Bread: %s', (_name, options) => {
  const kitchen = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'grain-utilization')
    player.minorPlayed = [CARD_ID]
    player.improvements = ['Major_Fireplace1']
    Object.assign(player.resources, { grain: 2, fruit: 2 })
    configure(state, player)
  }, options)
  const bakeOne = (session: ReturnType<typeof kitchen>, seat = 0) => bake(session, { Major_Fireplace1: 1 }, seat)

  it('positive: baking grain also turns exactly 1 fruit into 1 food and 1 point', () => {
    const session = kitchen()
    expectSameAfterUndoAndRestore(session, () => bakeOne(session), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const end = accept(entry, offered)
      expectTurnEnd(end)
      expect(farmer(entry).resources).toMatchObject({ grain: 1, fruit: 1, food: 23 })
      expect(bonusScore(end, CARD_ID)).toBe(1)
    })
  })

  it('negative: nothing without fruit, when declined or for another player', () => {
    expectTurnEnd(bakeOne(kitchen((_state, player) => { player.resources.fruit = 0 })))
    const declined = kitchen()
    const gained = changedGoods(declined)
    expectTurnEnd(skip(declined, bakeOne(declined)))
    expect(gained()).toEqual({ grain: -1, food: 2 })
    const other = kitchen((state, player) => {
      state.currentPlayerIndex = 1
      player.improvements = []
      state.players[1]!.improvements = ['Major_Fireplace1']
      Object.assign(state.players[1]!.resources, { grain: 1, fruit: 1 })
    })
    expectTurnEnd(bakeOne(other, 1))
  })

  it('negative: sowing at the same space without baking gives no offer', () => {
    const session = kitchen((_state, player) => { player.fields = [field(0, 4)]; player.improvements = [] })
    ok(session.takeAction(0, 'grain-utilization'))
    expectTurnEnd(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'grain' }] }))
  })

  it.each([['Major_Fireplace1', true], ['Major_CookingHearth1', true], ['Major_ClayOven', false]])('can be played with %s: %s', (major, allowed) => {
    expect(canPlayFromHand(irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.improvements = [major]
    }, options), CARD_ID)).toBe(allowed)
  })
})
