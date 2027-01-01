import { afterEach, describe, expect, it } from 'vitest'
import type { FruitTree, PlayerState } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, offeredTiles,
  pickTiles, tree,
} from './_helpers/irrigation-card-session'

const CARD_ID = 'W033_GraftingScion'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W033 Grafting Scion: %s', (_name, options) => {
  const shop = (trees: FruitTree[] = [], configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.stone = 1
    player.fruitTrees = trees
    configure(player)
  }, options)
  const emptyExcept = (player: PlayerState, ...open: { row: number; col: number }[]) => {
    const taken = [...open, ...player.roomTiles].map(positionKey)
    player.fields = getFarmyardTilePositions(player).filter(tile => !taken.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
  }

  it('positive: plants a level-3 tree on any empty space for the cost of the card and passes to the left', () => {
    const session = shop()
    const gained = changedGoods(session)
    const choosing = playFromHand(session, CARD_ID)
    expect(offeredTiles(choosing)).toHaveLength(13)
    expect(session.commitSelectionChoice(0, { positions: [at(0, 4), at(1, 4)] }).ok).toBe(false)
    expectTurnEnd(pickTiles(session, [at(0, 2)]))
    expect(farmer(session).fruitTrees).toEqual([tree(0, 2, 3)])
    expect(gained()).toEqual({ stone: -1 })
    expect(farmer(session).minorPlayed).toEqual([])
    expect(farmer(session, 1).minorHand).toContain(CARD_ID)
  })

  it('positive: takes the only empty space without a question', () => {
    const session = shop([], player => emptyExcept(player, at(1, 3)))
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(farmer(session).fruitTrees).toEqual([tree(1, 3, 3)])
  })

  it('comes back after undo and continues in a restored session', () => {
    const session = shop()
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, CARD_ID), entry => {
      expectTurnEnd(pickTiles(entry, [at(1, 4)]))
      expect(farmer(entry)).toMatchObject({ fruitTrees: [tree(1, 4, 3)], resources: { stone: 0 } })
    })
    expect(farmer(session)).toMatchObject({ fruitTrees: [], minorHand: [CARD_ID, '__test_placeholder__'] })
  })

  it('negative: cannot be played with a fruit tree or without an empty space', () => {
    const offered = (session: ReturnType<typeof shop>) => JSON.stringify(session.takeAction(0, 'meeting-place').interaction).includes(CARD_ID)
    expect(offered(shop())).toBe(true)
    expect(offered(shop([tree(0, 4)]))).toBe(false)
    expect(offered(shop([], player => emptyExcept(player)))).toBe(false)
  })
})
