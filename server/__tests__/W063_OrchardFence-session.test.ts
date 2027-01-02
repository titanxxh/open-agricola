import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { FruitTree, PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, tree,
} from './_helpers/irrigation-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { ok } from './_helpers/single-card-session'

const CARD_ID = 'W063_OrchardFence'
const pair = ['H-0-2', 'H-0-3', 'H-1-2', 'H-1-3', 'V-0-2', 'V-0-4']
const divider = 'V-0-3'
const extension = ['H-0-4', 'H-1-4', 'V-0-5']

const oldPasture = (player: PlayerState) => {
  player.fenceSegments = pair.map(edge => ({ edge, type: 'fence' }))
  player.pastures = [{ id: 'pasture-1', tiles: [at(0, 2), at(0, 3)], animalType: null, animalCount: 0 }]
}

afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W063 Orchard Fence: %s', (_name, options) => {
  const orchard = (trees: FruitTree[], configure: (player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      revealRoundSpaces(state, 'fencing')
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = trees
      player.resources.wood = 10
      configure(player)
    }, options)

  const fence = (session: GameSession, edges: string[]) => {
    const gained = changedGoods(session)
    ok(session.takeAction(0, 'fencing'))
    expectTurnEnd(session.commitSelectionChoice(0, { edges }))
    return gained()
  }

  it('positive: one pasture next to two trees gives exactly one fruit', () => {
    const session = orchard([tree(1, 2), tree(1, 3)])
    expect(fence(session, pair)).toEqual({ wood: -6, fruit: 1 })
    expect(farmer(session).pastures).toHaveLength(1)
  })

  it('positive: two new adjacent pastures give two fruit, also across restore and undo', () => {
    const session = orchard([tree(1, 2), tree(1, 3)])
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'fencing'), entry => {
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: [...pair, divider] }))
      expect(farmer(entry).pastures).toHaveLength(2)
      expect(farmer(entry).resources).toMatchObject({ wood: 3, fruit: 2 })
    })
    expect(farmer(session).resources).toMatchObject({ wood: 10, fruit: 0 })
  })

  it('positive: a mixed build rewards only the new enclosure and allows a divider', () => {
    const session = orchard([tree(1, 2), tree(1, 3), tree(1, 4)], oldPasture)
    expect(fence(session, [divider, ...extension])).toEqual({ wood: -4, fruit: 1 })
    expect(farmer(session).pastures).toHaveLength(3)
  })

  it('negative: a legal split gives no fruit even with a tree next to both halves', () => {
    const session = orchard([tree(1, 2), tree(1, 3)], oldPasture)
    expect(fence(session, [divider])).toEqual({ wood: -1 })
    expect(farmer(session).pastures).toHaveLength(2)
  })

  it('negative: an old pasture beside two trees gives nothing when the new one touches a tree diagonally', () => {
    const session = orchard([tree(1, 2), tree(1, 3)], oldPasture)
    expect(fence(session, [divider, ...extension])).toEqual({ wood: -4 })
    expect(farmer(session).pastures).toHaveLength(3)
  })

  it('negative: no reward without an adjacent tree or with the card in hand', () => {
    expect(fence(orchard([]), pair)).toEqual({ wood: -6 })
    expect(fence(orchard([tree(1, 4)]), pair)).toEqual({ wood: -6 })
    const hand = orchard([tree(1, 2)], player => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
    })
    farmer(hand, 1).minorPlayed = [CARD_ID]
    expect(fence(hand, pair)).toEqual({ wood: -6 })
    expect(farmer(hand, 1).resources.fruit).toBe(0)
  })
})
