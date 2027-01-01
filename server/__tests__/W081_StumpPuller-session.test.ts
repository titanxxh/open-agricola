import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, changedGoods, cutTrees, disposeIrrigationSessions, farmer, irrigationGame, tree,
} from './_helpers/irrigation-card-session'

const CARD_ID = 'W081_StumpPuller'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W081 Stump Puller: %s', (_name, options) => {
  const orchard = (configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    for (const owner of state.players) owner.fruitTrees = [tree(0, 2, 1), tree(0, 3, 4), tree(1, 3, 2)]
    configure(player)
  }, options)

  it.each([
    ['1 tree', [at(0, 2)], 2],
    ['2 trees', [at(0, 2), at(0, 3)], 7],
    ['3 trees', [at(0, 2), at(0, 3), at(1, 3)], 10],
  ])('positive: gives 1 more wood for each tree: %s', (_case, tiles, wood) => {
    const session = orchard()
    const gained = changedGoods(session)
    expect(cutTrees(session, tiles).interaction.stateId).toBe('idle')
    expect(gained()).toEqual({ wood })
  })

  it('negative: nothing in the hand or for the trees of another player', () => {
    const hand = orchard(player => { player.minorPlayed = []; player.minorHand = [CARD_ID] })
    cutTrees(hand, [at(0, 3)])
    expect(farmer(hand).resources.wood).toBe(4)
    const other = irrigationGame((state, player) => {
      state.currentPlayerIndex = 1
      player.minorPlayed = [CARD_ID]
      state.players[1]!.fruitTrees = [tree(0, 2, 3), tree(0, 3, 1)]
    }, options)
    cutTrees(other, [at(0, 2)], 1)
    expect([0, 1].map(seat => farmer(other, seat).resources.wood)).toEqual([0, 3])
  })
})
