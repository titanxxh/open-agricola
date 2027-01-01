import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  buildCanals, changedGoods, disposeIrrigationSessions, expectOffer, expectReactions, expectTurnEnd, farmer, irrigationGame,
  manualOrderGame, react, restored,
} from './_helpers/irrigation-card-session'
import { accept, endRound, field, ok } from './_helpers/single-card-session'

const CARD_ID = 'W064_Rushes'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W064 Rushes: %s', (_name, options) => {
  const reedFor = (edges: string[], configure: (player: PlayerState, state: GameState) => void = () => {}) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.wood = 3
      player.fields = [field(0, 3)]
      configure(player, state)
    }, options)
    const gained = changedGoods(session)
    expectTurnEnd(buildCanals(session, edges))
    return gained().reed ?? 0
  }

  it('positive: gives 1 reed for a canal on any side of a field tile, planted or not', () => {
    expect(reedFor(['H-1-4', 'H-1-3'])).toBe(1)
    expect(reedFor(['H-1-4', 'V-0-4'])).toBe(1)
    expect(reedFor(['H-1-4'], player => { player.fields = [field(1, 4, 'grain', 2), field(0, 4)] })).toBe(1)
  })

  it('positive: once in each round', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = ['W026_Ditch', CARD_ID]
      player.resources.wood = 3
      player.fields = [field(0, 4)]
    }, options)
    const offered = buildCanals(session, ['H-1-4'])
    accept(session, offered)
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['V-0-4'] }))
    expect(farmer(session).resources.reed).toBe(1)
    const saved = restored(session)
    for (const entry of [saved, session]) {
      endRound(entry)
      farmer(entry).resources.wood = 1
      expectOffer(buildCanals(entry, ['H-0-4']), 'W026_Ditch')
      expect(farmer(entry).resources.reed).toBe(1)
      ok(entry.resolveChoice(0, '__skip__'))
      expect(farmer(entry).resources.reed).toBe(2)
    }
  })

  it('takes the reed and its use back on undo', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.wood = 1
      player.fields = [field(0, 4)]
    }, options)
    for (const _attempt of [1, 2]) {
      buildCanals(session, ['H-1-4'])
      expect(farmer(session).resources.reed).toBe(1)
      ok(session.undoAction())
      expect(farmer(session).resources).toMatchObject({ reed: 0, wood: 1 })
    }
  })

  it('shares its window with W067_FloatingHarvest', () => {
    const session = manualOrderGame((_state, player) => {
      player.minorPlayed = [CARD_ID, 'W067_FloatingHarvest']
      player.resources.wood = 1
      player.fields = [field(0, 4)]
      player.fruitTrees = [{ row: 1, col: 4, wood: 1 }]
    }, options)
    const offered = buildCanals(session, ['H-1-4'])
    expectReactions(offered, [CARD_ID, 'W067_FloatingHarvest'])
    expectTurnEnd(react(session, offered, 'W067_FloatingHarvest'))
    expect(farmer(session).resources).toMatchObject({ reed: 1, fruit: 1 })
  })

  it('negative: nothing for a canal elsewhere, beside a card field, in the hand or for another player', () => {
    expect(reedFor(['H-2-4'])).toBe(0)
    expect(reedFor(['H-1-4'], player => { player.fields = []; player.minorPlayed = [CARD_ID, 'B068_Beanfield'] })).toBe(0)
    expect(reedFor(['H-1-4', 'H-1-3'], player => { player.minorPlayed = []; player.minorHand = [CARD_ID] })).toBe(0)
    expect(reedFor(['H-1-4', 'H-1-3'], (player, state) => { player.minorPlayed = []; state.players[1]!.minorPlayed = [CARD_ID] })).toBe(0)
  })
})
