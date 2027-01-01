import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { FarmTilePosition, FruitTree, PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, offeredTiles, pickTiles, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, endRound, ok, skip } from './_helpers/single-card-session'

const CARD_ID = 'W025_GraftingKnife'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W025 Grafting Knife: %s', (_name, options) => {
  const orchard = (trees: FruitTree[], configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.fruitTrees = trees
    player.resources.fruit = 1
    configure(player)
  }, options)
  const cut = (session: GameSession, ...tiles: FarmTilePosition[]) => {
    ok(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    return pickTiles(session, tiles)
  }
  const expectNoOffer = (session: GameSession, ...tiles: FarmTilePosition[]) =>
    expect(cut(session, ...tiles).interaction.stateId).toBe('idle')

  it('positive: pays 1 fruit to plant a level-1 tree in the space of a level-4 tree', () => {
    const session = orchard([tree(0, 4, 4), tree(1, 4, 2)])
    const gained = changedGoods(session)
    const offered = cut(session, at(0, 4))
    expectOffer(offered, CARD_ID)
    expect(accept(session, offered).interaction.stateId).toBe('idle')
    expect(farmer(session).fruitTrees).toEqual([tree(1, 4, 2), tree(0, 4, 1)])
    expect(gained()).toEqual({ wood: 4, fruit: -1 })
  })

  it('positive: once in each round, for one of the trees cut at the same time', () => {
    const session = orchard([tree(0, 4, 4), tree(1, 4, 4), tree(2, 4, 4), tree(1, 3, 1)], player => { player.resources.fruit = 3 })
    const choice = accept(session, cut(session, at(0, 4), at(1, 4), at(2, 4)))
    expect(choice.interaction.stateId).toBe('idle')
    expect(farmer(session).fruitTrees).toEqual([tree(1, 3, 1), tree(1, 4, 1)])
    expect(farmer(session).resources.fruit).toBe(2)

    farmer(session).fruitTrees![1]!.wood = 4
    expectNoOffer(session, at(1, 4))
    endRound(session)
    farmer(session).fruitTrees = [tree(1, 3, 1), tree(1, 4, 4)]
    expectOffer(cut(session, at(1, 4)), CARD_ID)
  })

  it('positive: lets the player choose the space when several can be planted', () => {
    const session = orchard([tree(0, 2, 4), tree(0, 4, 4), tree(0, 3, 1)], player => { player.resources.fruit = 2 })
    expect(offeredTiles(accept(session, cut(session, at(0, 2), at(0, 4))))).toEqual([at(0, 2), at(0, 4)])
    pickTiles(session, [at(0, 2)])
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 3, 1), tree(0, 2, 1)], resources: { fruit: 1 } })
  })

  it('positive: a level-3 tree counts with W116_PlumOrchard', () => {
    const session = orchard([tree(0, 4, 3)], player => { player.minorPlayed.push('W116_PlumOrchard') })
    expectOffer(cut(session, at(0, 4)), CARD_ID)
  })

  it('comes back after undo and continues in a restored session', () => {
    const session = orchard([tree(0, 4, 4)])
    const offered = cut(session, at(0, 4))
    const copy = restored(session)
    for (const [entry, prompt] of [[copy, copy.getState()], [session, offered]] as const) {
      accept(entry, prompt)
      expect(farmer(entry)).toMatchObject({ fruitTrees: [tree(0, 4, 1)], resources: { wood: 4, fruit: 0 } })
    }
    expectOffer(session.undoStep(0), CARD_ID)
    expect(farmer(session)).toMatchObject({ fruitTrees: [], resources: { wood: 4, fruit: 1 } })
    expect(farmer(session).cardStates[CARD_ID]?.extraData?.usedRound).toBeUndefined()
  })

  it('negative: nothing for a smaller tree, without fruit, away from other trees, or when declined', () => {
    expectNoOffer(orchard([tree(0, 4, 3)]), at(0, 4))
    expectNoOffer(orchard([tree(0, 4, 4)], player => { player.resources.fruit = 0 }), at(0, 4))
    expectNoOffer(orchard([tree(0, 4, 4), tree(2, 2, 1)]), at(0, 4))
    expectNoOffer(orchard([tree(0, 4, 4)], player => { player.minorPlayed = []; player.minorHand = [CARD_ID] }), at(0, 4))

    const declined = orchard([tree(0, 4, 4)])
    skip(declined, cut(declined, at(0, 4)))
    expect(farmer(declined)).toMatchObject({ fruitTrees: [], resources: { fruit: 1, wood: 4 } })
    expect(farmer(declined).cardStates[CARD_ID]?.extraData?.usedRound).toBeUndefined()
  })
})
