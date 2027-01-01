import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, farmer, follow, goodsFrom, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, pick, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'W102_FruitCores'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W102 Fruit Cores: %s', (_name, options) => {
  const press = (fruit: number, configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'fruit-utilization')
    player.minorPlayed = [CARD_ID]
    player.improvements = ['Major_Fireplace1']
    player.resources.fruit = fruit
    configure(player)
  }, options)

  it.each([1, 3])('positive: pressing %i fruit at Fruit Utilization gives as much food', count => {
    const session = press(4)
    expectSameAfterUndoAndRestore(session, () => follow(session, session.takeAction(0, 'fruit-utilization'), 'press-fruit'), (entry, offered) => {
      const gained = changedGoods(entry)
      pick(entry, offered, { gained: { cider: count } })
      expect(gained()).toEqual({ fruit: -count, cider: count, food: count })
    })
  })

  it('positive: counts the Food Press during the harvest', () => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.improvements = ['Major_Irrigation_FoodPress']
      player.resources.fruit = 1
      enterHarvestRound(state)
    }, options)
    const offered = ok(session.performRoundEnd())
    expect(farmer(session).resources.food).toBe(20)
    accept(session, offered)
    expect(goodsFrom(session, CARD_ID)).toEqual([{ food: 1 }])
    expect(farmer(session).resources).toMatchObject({ fruit: 0, cider: 2 })
  })

  it('positive: counts the cider of W106_HandPress', () => {
    const session = press(2, player => { player.minorPlayed.push('W106_HandPress') })
    const gained = changedGoods(session)
    accept(session, turnIntoFood(session, { fruit: 1 }))
    expect(gained()).toEqual({ fruit: -2, food: 2, cider: 1 })
  })

  it('negative: nothing for fruit turned into food or for the press of another player', () => {
    const eaten = press(2)
    const gained = changedGoods(eaten)
    turnIntoFood(eaten, { fruit: 1 })
    expect(gained()).toEqual({ fruit: -1, food: 1 })
    const other = irrigationGame((state, player) => {
      revealRoundSpaces(state, 'fruit-utilization')
      state.currentPlayerIndex = 1
      player.minorPlayed = [CARD_ID]
      state.players[1]!.improvements = ['Major_Fireplace1']
      state.players[1]!.resources.fruit = 1
    }, options)
    follow(other, other.takeAction(1, 'fruit-utilization'), 'press-fruit')
    expect([0, 1].map(seat => farmer(other, seat).resources.food)).toEqual([20, 20])
  })
})
