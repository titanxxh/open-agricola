import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import {
  buildCanals, changedGoods, disposeIrrigationSessions, expectReactions, expectTurnEnd, farmer, irrigationGame, manualOrderGame, react,
  tree,
} from './_helpers/irrigation-card-session'
import { accept, endRound, ok } from './_helpers/single-card-session'

const CARD_ID = 'W067_FloatingHarvest'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W067 Floating Harvest: %s', (_name, options) => {
  const fruitFor = (edges: string[], configure: (player: PlayerState) => void = () => {}) => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.wood = 3
      player.fruitTrees = [tree(0, 3)]
      configure(player)
    }, options)
    const gained = changedGoods(session)
    expectTurnEnd(buildCanals(session, edges))
    return gained().fruit ?? 0
  }

  it('positive: gives 1 fruit for a canal beside a fruit tree, once in each round', () => {
    expect(fruitFor(['H-1-4', 'H-1-3'])).toBe(1)
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = ['W026_Ditch', CARD_ID]
      player.resources.wood = 3
      player.fruitTrees = [tree(0, 4)]
    }, options)
    accept(session, buildCanals(session, ['H-1-4']))
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['V-0-4'] }))
    expect(farmer(session).resources.fruit).toBe(1)
    endRound(session)
    buildCanals(session, ['H-0-4'])
    ok(session.resolveChoice(0, '__skip__'))
    expect(farmer(session).resources.fruit).toBe(2)
  })

  it('positive: also for the free canal of a mill in the harvest', () => {
    const session = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = [tree(1, 4)]
      ownMill(state, 0, 'Brine', 'fishing', { goods: { food: 1, canal: 1 } })
    }, options)
    let response = ok(session.performRoundEnd())
    while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      response = ok(session.resolveChoice(response.interaction.playerIndex, '__skip__'))
    }
    const before = farmer(session).resources.fruit
    ok(session.commitSelectionChoice(0, { edges: ['H-1-4'] }))
    expect(farmer(session).resources.fruit).toBe(before! + 1)
  })

  it('takes the fruit and its use back on undo', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.wood = 1
      player.fruitTrees = [tree(0, 4)]
    }, options)
    for (const _attempt of [1, 2]) {
      buildCanals(session, ['H-1-4'])
      expect(farmer(session).resources.fruit).toBe(1)
      ok(session.undoAction())
      expect(farmer(session).resources).toMatchObject({ fruit: 0, wood: 1 })
    }
  })

  it('shares its window with W041_RiverPebbles', () => {
    const session = manualOrderGame((_state, player) => {
      player.minorPlayed = [CARD_ID, 'W041_RiverPebbles']
      player.resources.wood = 1
      player.fruitTrees = [tree(0, 4)]
    }, options)
    const offered = buildCanals(session, ['H-1-4'])
    expectReactions(offered, [CARD_ID, 'W041_RiverPebbles'])
    expectTurnEnd(react(session, offered, 'W041_RiverPebbles'))
    expect(farmer(session).resources.fruit).toBe(1)
    expect(session.state.futureMeeples).toHaveLength(1)
  })

  it('negative: nothing for a canal elsewhere, without a tree or with the card in the hand', () => {
    expect(fruitFor(['H-2-4'])).toBe(0)
    expect(fruitFor(['H-1-4', 'H-1-3'], player => { player.fruitTrees = [] })).toBe(0)
    expect(fruitFor(['H-1-4', 'H-1-3'], player => { player.minorPlayed = []; player.minorHand = [CARD_ID] })).toBe(0)
  })
})
