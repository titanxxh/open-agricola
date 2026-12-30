import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { FruitTree } from '../../shared/contract/types'
import { createIrrigationGame, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W112_EarlyHarvest'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const tree = (index: number, wood: number): FruitTree => ({ row: index % 3, col: 4 - Math.floor(index / 3), wood })

describe.each(irrigationVariants)('W112 Early Harvest: %s', (_name, options) => {
  const play = (levels: number[]) => {
    const trees = levels.map((wood, index) => tree(index, wood))
    const session = createIrrigationGame((state, player) => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { food: 2, fruit: 0 })
      player.fruitTrees = trees
      state.players[1]!.fruitTrees = [tree(0, 4)]
    }, options)
    sessions.push(session)
    const { state } = playFromHand(session, CARD_ID)
    expect(state.players[0]!.fruitTrees).toEqual(trees)
    expect(state.players[1]!.minorHand).toContain(CARD_ID)
    return state.players[0]!.resources
  }

  it('positive: gives 1 fruit for each level-4 tree, at most 4', () => {
    expect(play([4, 3, 4])).toMatchObject({ food: 0, fruit: 2 })
    expect(play([4, 4, 4, 4, 4])).toMatchObject({ food: 0, fruit: 4 })
  })

  it('negative: lower trees and the trees of another player give nothing', () => {
    expect(play([1, 2, 3])).toMatchObject({ food: 0, fruit: 0 })
  })
})
