import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { FruitTree } from '../../shared/contract/types'
import { createIrrigationGame, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W061_Brushwood'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

describe.each(irrigationVariants)('W061 Brushwood: %s', (_name, options) => {
  const play = (trees: FruitTree[]) => {
    const session = createIrrigationGame((state, player) => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 0
      player.fruitTrees = trees
      state.players[1]!.fruitTrees = [{ row: 0, col: 4, wood: 4 }]
    }, options)
    sessions.push(session)
    return playFromHand(session, CARD_ID)
  }

  it('positive: gives 1 wood for each tree of any level, keeps the trees and passes to the left', () => {
    const trees = [{ row: 0, col: 4, wood: 1 }, { row: 1, col: 4, wood: 4 }, { row: 2, col: 4, wood: 2 }]
    const { state } = play(trees)
    expect(state.players[0]!.resources.wood).toBe(3)
    expect(state.players[0]!.fruitTrees).toEqual(trees)
    expect(state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: without a tree of its player it gives nothing', () => {
    const { state } = play([])
    expect(state.players[0]!.resources.wood).toBe(0)
    expect(state.players[1]!.resources.wood).toBe(0)
    expect(state.players[1]!.minorHand).toContain(CARD_ID)
  })
})
