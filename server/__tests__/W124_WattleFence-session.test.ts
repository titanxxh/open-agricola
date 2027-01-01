import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, tree,
} from './_helpers/irrigation-card-session'
import { ok } from './_helpers/single-card-session'

const PASTURE = ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5']

const CARD_ID = 'W124_WattleFence'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W124 Wattle Fence: %s', (_name, options) => {
  const farm = (trees: number, wood: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'fencing')
    player.minorPlayed = [CARD_ID]
    player.fruitTrees = [tree(2, 1), tree(2, 2), tree(2, 3), tree(1, 1), tree(1, 2)].slice(0, trees)
    player.resources.wood = wood
    configure(state, player)
  }, options)

  it.each([[1, 3], [2, 2], [5, 0]])('positive: with %i tree(s) 4 fences cost %i wood', (trees, cost) => {
    const session = farm(trees, 4)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'fencing'), entry => {
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: PASTURE, palisadeEdges: [] }))
      expect(farmer(entry)).toMatchObject({ resources: { wood: 4 - cost } })
      expect(farmer(entry).pastures).toHaveLength(1)
    })
  })

  it('positive: the discount opens the action without enough wood, as often as fences are built', () => {
    expectTurnEnd((() => {
      const session = farm(4, 0)
      ok(session.takeAction(0, 'fencing'))
      return session.commitSelectionChoice(0, { edges: PASTURE, palisadeEdges: [] })
    })())
    expect(farm(3, 0).getActionAvailability(0).fencing).toBe(false)
  })

  it('negative: no discount without a tree or for another player', () => {
    const none = farm(0, 4)
    ok(none.takeAction(0, 'fencing'))
    expectTurnEnd(none.commitSelectionChoice(0, { edges: PASTURE, palisadeEdges: [] }))
    expect(farmer(none).resources.wood).toBe(0)
    const other = farm(4, 0, state => {
      state.currentPlayerIndex = 1
      state.players[1]!.fruitTrees = [tree(2, 1)]
      state.players[1]!.resources.wood = 3
    })
    expect(other.getActionAvailability(1).fencing).toBe(false)
  })

  it('needs 3 occupations to be played', () => {
    const shop = (count: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = ['A114_Conjurer', 'A115_ChiefForester', 'A116_WoodHarvester'].slice(0, count)
    }, options)
    expect(canPlayFromHand(shop(3), CARD_ID)).toBe(true)
    expect(canPlayFromHand(shop(2), CARD_ID)).toBe(false)
  })
})
