import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { occupy, ok } from './_helpers/single-card-session'

const CARD_ID = 'W023_HouseBrew'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W023 House Brew: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it('positive: the first Day Laborer of a round also gives 1 cider', () => {
    const session = farm()
    const gained = changedGoods(session)
    expectTurnEnd(ok(session.takeAction(0, 'day-laborer')))
    expect(gained()).toEqual({ food: 2, cider: 1 })
  })

  it('negative: only once in a round, and again in a later round', () => {
    const drink = (round: number) => {
      const session = farm((state, player) => {
        state.round = round
        player.cardStates[CARD_ID] = { extraData: { usedRound: 2 } }
      })
      const gained = changedGoods(session)
      expectTurnEnd(ok(session.takeAction(0, 'day-laborer')))
      return gained()
    }
    expect(drink(2)).toEqual({ food: 2 })
    expect(drink(3)).toEqual({ food: 2, cider: 1 })
  })

  it('positive: a use by drinking with a friend gives the cider too', () => {
    const session = farm(state => occupy(state, 1, 'day-laborer'))
    const gained = changedGoods(session)
    ok(session.takeAction(0, 'day-laborer'))
    expectTurnEnd(ok(session.resolveChoice(0, 'with-cider:day-laborer')))
    expect(gained()).toEqual({ food: 2 })
    expect(farmer(session).cardStates[CARD_ID]?.extraData?.usedRound).toBe(session.state.round)
  })

  it('negative: another space and another player give no cider', () => {
    const session = farm(state => { state.currentPlayerIndex = 1 })
    const goods = [changedGoods(session), changedGoods(session, 1)]
    expectTurnEnd(ok(session.takeAction(1, 'day-laborer')))
    expect(goods.map(change => change())).toEqual([{}, { food: 2 }])
    const seeds = farm()
    const grain = changedGoods(seeds)
    expectTurnEnd(ok(seeds.takeAction(0, 'grain-seeds')))
    expect(grain()).toEqual({ grain: 1 })
  })
})
