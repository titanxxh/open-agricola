import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  changedGoods, disposeIrrigationSessions, exchangesBy, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, bake, offers, pick, skip } from './_helpers/single-card-session'

const CARD_ID = 'W133_RoadsideStand'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W133 Roadside Stand: %s', (_name, options) => {
  const kitchen = (goods: Partial<PlayerState['resources']>, configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.minorPlayed = [CARD_ID]
      player.improvements = ['Major_Fireplace1']
      Object.assign(player.resources, goods)
      configure(state, player)
    }, options)
  const bakeOne = (session: ReturnType<typeof kitchen>, seat = 0) => bake(session, { Major_Fireplace1: 1 }, seat)

  it.each([['grain', { grain: 1, vegetable: 1 }], ['vegetable', { grain: 2, vegetable: 0 }]] as const)('positive: exchanges exactly 1 %s for 1 cider after baking', (crop, left) => {
    const session = kitchen({ grain: 3, vegetable: 1 })
    expectSameAfterUndoAndRestore(session, () => bakeOne(session), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(offers(offered).filter(({ paid }) => paid).map(({ paid, gained }) => [paid, gained])).toEqual([[{ grain: 1 }, { cider: 1 }], [{ vegetable: 1 }, { cider: 1 }]])
      expectTurnEnd(pick(entry, offered, { paid: { [crop]: 1 } }))
      expect(farmer(entry).resources).toMatchObject({ ...left, cider: 2, food: 22 })
      expect(exchangesBy(entry, CARD_ID)).toEqual([[{ [crop]: 1 }, { cider: 1 }]])
    })
  })

  it('positive: offers the only crop that is left', () => {
    const session = kitchen({ grain: 1, vegetable: 1 })
    const gained = changedGoods(session)
    expectTurnEnd(accept(session, bakeOne(session)))
    expect(gained()).toEqual({ grain: -1, vegetable: -1, food: 2, cider: 1 })
  })

  it('negative: nothing without a crop, when declined or for another player', () => {
    expectTurnEnd(bakeOne(kitchen({ grain: 1 })))
    const declined = kitchen({ grain: 2 })
    expectTurnEnd(skip(declined, bakeOne(declined)))
    expect(farmer(declined).resources).toMatchObject({ grain: 1, cider: 1 })
    const other = kitchen({ grain: 1 }, state => {
      state.currentPlayerIndex = 1
      state.players[0]!.improvements = []
      state.players[1]!.improvements = ['Major_Fireplace1']
      state.players[1]!.resources.grain = 2
    })
    expectTurnEnd(bakeOne(other, 1))
  })
})
