import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { CANAL_SUPPLY } from '../../shared/contract/irrigation'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectTurnEnd, irrigationGame,
} from './_helpers/irrigation-card-session'
import { ok, stock } from './_helpers/single-card-session'

const CARD_ID = 'W032_DriveBelt'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W032 Drive Belt: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it.each([0, 1])('positive: a space that the mill of seat %i covers also gives 1 food', owner => {
    const session = farm(state => { stock(state, 'clay-pit', { clay: 2 }); ownMill(state, owner, 'Pug', 'clay-pit') })
    const gained = changedGoods(session)
    expectTurnEnd(ok(session.takeAction(0, 'clay-pit')))
    expect(gained()).toMatchObject({ food: 1 })
  })

  it('negative: a space without a mill and another player give no food', () => {
    const plain = farm(state => { stock(state, 'clay-pit', { clay: 2 }); ownMill(state, 0, 'Fiber', 'reed-bank') })
    const clay = changedGoods(plain)
    expectTurnEnd(ok(plain.takeAction(0, 'clay-pit')))
    expect(clay()).toEqual({ clay: 2 })
    const other = farm(state => { state.currentPlayerIndex = 1; stock(state, 'clay-pit', { clay: 2 }); ownMill(state, 1, 'Pug', 'clay-pit') })
    const goods = changedGoods(other)
    expectTurnEnd(ok(other.takeAction(1, 'clay-pit')))
    expect(goods()).toEqual({})
  })

  it('negative: does not open an empty Fishing with nothing to do at the Brine Mill', () => {
    const open = (food: number, canals: number) => farm(state => {
      stock(state, 'fishing', { food })
      ownMill(state, 1, 'Brine', 'fishing')
      state.players[1]!.canals = Array.from({ length: canals }, () => 'H-1-4')
    }).takeAction(0, 'fishing').ok
    expect([open(0, CANAL_SUPPLY), open(1, CANAL_SUPPLY), open(0, 0)]).toEqual([false, true, true])
  })
})
