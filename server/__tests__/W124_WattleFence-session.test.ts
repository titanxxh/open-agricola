import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, tree,
} from './_helpers/irrigation-card-session'
import { anytime, ok } from './_helpers/single-card-session'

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

  it.each([
    [1, 'F088_FenceDealer', 2], [2, 'F088_FenceDealer', 1], [1, 'CWM021_FenceDealer', 2], [2, 'CWM021_FenceDealer', 1], [5, 'A088_HedgeKeeper', 0],
  ])('with %i tree(s) and %s 4 fences cost %i wood at the space and through Hayward', (trees, cardId, cost) => {
    for (const anytimeBuild of [false, true]) {
      const session = farm(trees, 9, (_state, player) => { player.occupationPlayed = ['A170_Hayward', cardId] })
      ok(anytimeBuild ? anytime(session, 'A170-hayward-anytime-fence') : session.takeAction(0, 'fencing'))
      const built = ok(session.commitSelectionChoice(0, { edges: PASTURE, palisadeEdges: [] }))
      if (!anytimeBuild) expectTurnEnd(built)
      expect(farmer(session)).toMatchObject({ pastures: [{}], resources: { wood: 9 - cost } })
    }
  })

  it.each([[0, 6], [2, 4], [5, 4]])('negative: with %i tree(s) 2 fences and 2 palisades cost %i wood', (trees, cost) => {
    const session = farm(trees, 9, (_state, player) => { player.minorPlayed.push('B030_WoodPalisades') })
    ok(session.takeAction(0, 'fencing'))
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['H-1-4', 'V-0-4'], palisadeEdges: ['H-0-4', 'V-0-5'] }))
    expect(farmer(session).resources.wood).toBe(9 - cost)
  })

  it('negative: the fixed price of Open Air Farmer stays 2 wood', () => {
    const session = farm(2, 9, (_state, player) => { player.occupationHand = ['B149_OpenAirFarmer', '__test_placeholder__'] })
    ok(session.takeAction(0, 'lessons'))
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['H-0-4', 'H-2-4', 'V-0-4', 'V-0-5', 'V-1-4', 'V-1-5'], palisadeEdges: [] }))
    expect(farmer(session)).toMatchObject({ pastures: [{}], resources: { wood: 7 } })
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
