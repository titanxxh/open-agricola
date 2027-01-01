import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectTurnEnd, irrigationGame,
} from './_helpers/irrigation-card-session'
import { occupy, ok, stock } from './_helpers/single-card-session'

const CARD_ID = 'W069_WaterCaltrop'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W069 Water Caltrop: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  const fish = (food: number, spaceId = 'fishing') => {
    const session = farm(state => stock(state, spaceId, { food }))
    const gained = changedGoods(session)
    expectTurnEnd(ok(session.takeAction(0, spaceId)))
    return gained()
  }

  it('positive: 3 food from Fishing also give 1 fruit', () => {
    expect(fish(3)).toEqual({ food: 3, fruit: 1 })
    expect(fish(5)).toEqual({ food: 5, fruit: 1 })
  })

  it('negative: 2 food give no fruit', () => {
    expect(fish(2)).toEqual({ food: 2 })
  })

  it('negative: the food printed on the space that cider gives does not count', () => {
    const session = farm(state => { stock(state, 'fishing', { food: 2 }); occupy(state, 1, 'fishing') })
    const gained = changedGoods(session)
    ok(session.takeAction(0, 'fishing'))
    expectTurnEnd(ok(session.resolveChoice(0, 'with-cider:fishing')))
    expect(gained()).toEqual({ food: 3, cider: -1 })
  })

  it('negative: another player gets no fruit, and gives none to the owner', () => {
    const session = farm(state => { state.currentPlayerIndex = 1; stock(state, 'fishing', { food: 4 }) })
    const goods = [changedGoods(session), changedGoods(session, 1)]
    expectTurnEnd(ok(session.takeAction(1, 'fishing')))
    expect(goods.map(change => change())).toEqual([{}, { food: 4 }])
  })
})
