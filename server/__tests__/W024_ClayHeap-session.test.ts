import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import {
  buildCanals, canPlayFromHand, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd,
  farmer, goodsFrom, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, pick } from './_helpers/single-card-session'

const CARD_ID = 'W024_ClayHeap'
const EDGES = ['H-1-4', 'H-1-3', 'H-1-2']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W024 Clay Heap: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.resources.wood = 3
    configure(state, player)
  }, options)

  it.each([1, 2, 3])('positive: gets as much clay as the %i newly built canals, ignoring existing canals', count => {
    const session = farm((_state, player) => { player.canals = ['H-2-4'] })
    expectTurnEnd(buildCanals(session, EDGES.slice(0, count)))
    expect(farmer(session).resources).toMatchObject({ wood: 3 - count, clay: count })
    expect(goodsFrom(session, CARD_ID)).toEqual(count === 1 ? [] : [{ clay: count - 1 }])
  })

  it.each(['clay', 'stone', 'reed'])('Drainage Mill: choosing %s only multiplies clay', good => {
    const session = farm(state => ownMill(state, 1, 'Drainage', 'irrigation'))
    expectSameAfterUndoAndRestore(session, () => buildCanals(session, EDGES), (entry, choice) => {
      expect(offers(choice).map(option => option.gained)).toEqual([{ clay: 1 }, { stone: 1 }, { reed: 1 }])
      expectTurnEnd(pick(entry, choice, { gained: { [good]: 1 } }))
      expect(farmer(entry).resources).toMatchObject({
        wood: 0, clay: good === 'clay' ? 3 : 0, stone: good === 'stone' ? 1 : 0, reed: good === 'reed' ? 1 : 0,
      })
    })
  })

  it('counts the Irrigation body separately from a preceding card reaction', () => {
    const session = farm((_state, player) => { player.minorPlayed.push('W020_CanalBlueprint') })
    const offered = ok(session.takeAction(0, 'irrigation'))
    expectOffer(offered, 'W020_CanalBlueprint')
    accept(session, offered)
    ok(session.commitSelectionChoice(0, { edges: EDGES.slice(0, 1) }))
    expectTurnEnd(session.commitSelectionChoice(0, { edges: EDGES.slice(1) }))
    expect(farmer(session)).toMatchObject({ canals: EDGES, resources: { wood: 1, food: 19, clay: 2 } })
    expect(goodsFrom(session, CARD_ID)).toEqual([{ clay: 1 }])
  })

  it('negative: another player using Irrigation gets only the printed clay', () => {
    const session = farm(state => { state.currentPlayerIndex = 1; state.players[1]!.resources.wood = 3 })
    expectTurnEnd(buildCanals(session, EDGES, 1))
    expect(farmer(session, 1).resources.clay).toBe(1)
    expect(farmer(session).resources.clay).toBe(0)
  })

  it('requires two occupations', () => {
    const hand = (occupations: string[]) => farm((_state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = occupations
    })
    expect(canPlayFromHand(hand(['__a__']), CARD_ID)).toBe(false)
    expect(canPlayFromHand(hand(['__a__', '__b__']), CARD_ID)).toBe(true)
  })
})
