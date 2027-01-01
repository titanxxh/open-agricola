import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
import type { CardImpl } from '../../shared/cards/registry'
import { gainLeaf } from '../../shared/cards/helpers/pay-gain-node'
import { irrigationVariants, ownMill, playFromHand } from './_helpers/irrigation-fixtures'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import {
  at, buildCanals, changedGoods, disposeIrrigationSessions, expectOffer, expectReactions, expectSameAfterUndoAndRestore, expectTurnEnd,
  farmer, irrigationGame, manualOrderGame, offeredTiles, pickTiles, react, tree, treeLevels,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W065_ManuredPit'
const TILES = [at(0, 4), at(1, 4), at(2, 4)]
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W065 Manured Pit: %s', (_name, options) => {
  const game = (fruit: number, food: number, configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { fruit, food })
      configure(state, player)
    }, options)
  const plant = (session: GameSession, tiles: FarmTilePosition[]): SessionResponse => {
    ok(session.takeAction(0, 'fruit-utilization'))
    return pickTiles(session, tiles)
  }

  it('positive: grows any of the new trees to level 2 for 1 food each, and no older tree', () => {
    const session = game(3, 5, (_state, player) => { player.fruitTrees = [tree(0, 3)] })
    const gained = changedGoods(session)
    const offered = plant(session, TILES)
    expectOffer(offered, CARD_ID)
    expect(waiting(offered).request.options![0]!.effectPreview).toMatchObject({ kind: 'unitCost', unit: 'fruitTree', resourcesPaid: { food: 1 } })
    expect(offeredTiles(accept(session, offered))).toEqual(TILES)
    expectTurnEnd(pickTiles(session, [TILES[0]!, TILES[2]!]))
    expect(farmer(session).fruitTrees).toEqual([tree(0, 3), tree(0, 4, 2), tree(1, 4), tree(2, 4, 2)])
    expect(gained()).toEqual({ fruit: -3, food: -2 })
  })

  it('positive: asks for no space after planting one tree, and offers no more trees than the food pays', () => {
    const one = game(1, 5)
    expectTurnEnd(accept(one, plant(one, [TILES[0]!])))
    expect(farmer(one)).toMatchObject({ fruitTrees: [tree(0, 4, 2)], resources: { food: 4 } })

    const poor = game(3, 1)
    const { request } = waiting(accept(poor, plant(poor, TILES)))
    expect(request).toMatchObject({ kind: 'selection', selection: { maxSelections: 1 } })
  })

  it('positive: also on the space that the Orchard Mill covers', () => {
    const session = game(1, 5, state => ownMill(state, 1, 'Orchard', 'fruit-utilization'))
    expect(offeredTiles(ok(session.takeAction(0, 'fruit-utilization')))).toHaveLength(13)
    expectOffer(pickTiles(session, [TILES[0]!]), CARD_ID)
  })

  it('comes back after undo and continues in a restored session', () => {
    const session = game(2, 2)
    expectSameAfterUndoAndRestore(session, () => plant(session, TILES.slice(0, 2)), (entry, offered) => {
      accept(entry, offered)
      expectTurnEnd(pickTiles(entry, TILES.slice(0, 2)))
      expect(treeLevels(entry)).toEqual([2, 2])
      expect(farmer(entry).resources).toMatchObject({ fruit: 0, food: 0 })
    })
  })

  it('shares its window with another reaction to planting', () => {
    const rival = 'C049_BeerStall'
    const impl: CardImpl = {
      listeners: [{
        id: 'test-after-planting', cardIds: [rival], actions: ['plant-fruit-trees'], phases: ['after'],
        handler: () => ({ sourceCard: rival, flow: gainLeaf(rival, { food: 1 }) }),
      }],
      reaches: [],
    }
    const session = loadTestCardImpls(manualOrderGame((_state, player) => {
      player.minorPlayed = [CARD_ID, rival]
      Object.assign(player.resources, { fruit: 1, food: 0 })
    }, options), { [rival]: impl })
    const offered = plant(session, [TILES[0]!])
    expectReactions(offered, [rival, CARD_ID])
    expect(waiting(offered).request.options?.find(({ sourceCard }) => sourceCard === CARD_ID)?.disabled).toBe(true)
    const next = react(session, offered, rival)
    expectReactions(next, [CARD_ID])
    accept(session, react(session, next, CARD_ID))
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 4, 2)], resources: { food: 0 } })
  })

  it('negative: nothing when declined, without food, with the card in the hand or for a tree that a card plants', () => {
    const declined = game(1, 5)
    expectTurnEnd(skip(declined, plant(declined, [TILES[0]!])))
    expect(farmer(declined)).toMatchObject({ fruitTrees: [tree(0, 4)], resources: { food: 5 } })

    expectTurnEnd(plant(game(1, 0), [TILES[0]!]))
    expectTurnEnd(plant(game(1, 5, (_state, player) => { player.minorPlayed = []; player.minorHand = [CARD_ID] }), [TILES[0]!]))

    const scion = game(0, 5, (_state, player) => {
      player.minorHand = ['W033_GraftingScion', '__test_placeholder__']
      player.resources.stone = 1
    })
    playFromHand(scion, 'W033_GraftingScion')
    expectTurnEnd(pickTiles(scion, [TILES[0]!]))
  })

  it('negative: W059_WaterWheel plants with the effect of the space, not on the space', () => {
    const session = game(1, 5, (state, player) => {
      player.minorPlayed.push('W059_WaterWheel')
      player.resources.wood = 1
      ownMill(state, 0, 'Orchard', 'fruit-utilization', { level: 3 })
    })
    accept(session, buildCanals(session, ['H-0-4']))
    expectTurnEnd(pickTiles(session, [at(1, 4)]))
    expect(treeLevels(session)).toEqual([1])
  })
})
