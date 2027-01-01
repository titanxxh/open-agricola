import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectTurnEnd, irrigationGame,
} from './_helpers/irrigation-card-session'
import { occupy, ok, stock } from './_helpers/single-card-session'

const CARD_ID = 'W016_OrchardSaw'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W016 Orchard Saw: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it('positive: a Wood accumulation space with 4 wood also gives 1 fruit', () => {
    const session = farm(state => stock(state, 'forest', { wood: 4 }))
    const gained = changedGoods(session)
    expectTurnEnd(ok(session.takeAction(0, 'forest')))
    expect(gained()).toEqual({ wood: 4, fruit: 1 })
  })

  it('negative: 3 wood, another resource and another player give no fruit', () => {
    const few = farm(state => stock(state, 'forest', { wood: 3 }))
    const wood = changedGoods(few)
    expectTurnEnd(ok(few.takeAction(0, 'forest')))
    expect(wood()).toEqual({ wood: 3 })

    const pit = farm(state => stock(state, 'clay-pit', { clay: 5 }))
    const clay = changedGoods(pit)
    expectTurnEnd(ok(pit.takeAction(0, 'clay-pit')))
    expect(clay()).toEqual({ clay: 5 })

    const other = farm(state => { state.currentPlayerIndex = 1; stock(state, 'forest', { wood: 4 }) })
    const fruit = [changedGoods(other), changedGoods(other, 1)]
    expectTurnEnd(ok(other.takeAction(1, 'forest')))
    expect(fruit.map(change => change())).toEqual([{}, { wood: 4 }])
  })

  it('negative: the wood printed on the space that cider gives is not on the space', () => {
    const session = farm(state => { stock(state, 'forest', { wood: 1 }); occupy(state, 1, 'forest') })
    const gained = changedGoods(session)
    ok(session.takeAction(0, 'forest'))
    expectTurnEnd(ok(session.resolveChoice(0, 'with-cider:forest')))
    expect(gained()).toEqual({ wood: 4, cider: -1 })
  })
})
