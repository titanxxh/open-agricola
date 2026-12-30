import type { EventSink } from '../contract/events'
import type { FarmOperationResult, FarmTilePosition, FruitTree, PlayerState } from '../contract/types'
import { countTileWater } from './canals'
import { commitFarmOperation } from './farm-operations'
import { getNextConnectedPositions, positionKey } from './farmyard-geometry'
import { getUsableFarmyardTilePositions } from './farmyard-usage'

export const MAX_FRUIT_TREE_WOOD = 4

export const getFruitTreeTilesInReach = (player: PlayerState, count: number): FarmTilePosition[] => {
  const trees = player.fruitTrees
  if (trees === undefined || count <= 0) return []
  const open = getUsableFarmyardTilePositions(player)
  if (trees.length === 0) return open
  const reached: FarmTilePosition[] = []
  for (let step = 0; step < count; step += 1) {
    const next = getNextConnectedPositions(open, [...trees, ...reached])
    if (next.length === 0) break
    reached.push(...next)
  }
  return reached
}

export type FruitTreeGrowth = { trees: FruitTree[]; grown: FruitTree[]; levels: number; fruit: number }

export const planFruitTreeGrowth = (player: Pick<PlayerState, 'canals' | 'fruitTrees'>): FruitTreeGrowth => {
  const grown: FruitTree[] = []
  let levels = 0
  let fruit = 0
  const trees = (player.fruitTrees ?? []).map(tree => {
    const target = tree.wood + countTileWater(player, tree)
    const next = { ...tree, wood: Math.min(target, MAX_FRUIT_TREE_WOOD) }
    if (target > MAX_FRUIT_TREE_WOOD) fruit += 1
    if (next.wood > tree.wood) grown.push(next)
    levels += next.wood - tree.wood
    return next
  })
  return { trees, grown, levels, fruit }
}

export const hasGrowingFruitTrees = (player: Pick<PlayerState, 'canals' | 'fruitTrees'>): boolean => {
  const { levels, fruit } = planFruitTreeGrowth(player)
  return levels > 0 || fruit > 0
}

export const plantFruitTrees = (
  player: PlayerState,
  tiles: readonly FarmTilePosition[],
  eventSink?: EventSink,
): FarmOperationResult => commitFarmOperation(player, {
  kind: 'fruit-trees',
  trees: [...(player.fruitTrees ?? []), ...tiles.map(({ row, col }) => ({ row, col, wood: 1 }))],
  positions: tiles,
}, eventSink)

export const growFruitTrees = (player: PlayerState, eventSink?: EventSink): FruitTreeGrowth => {
  const growth = planFruitTreeGrowth(player)
  if (growth.grown.length > 0) {
    commitFarmOperation(player, { kind: 'fruit-trees', trees: growth.trees, positions: growth.grown }, eventSink)
  }
  return growth
}

export const cutFruitTrees = (
  player: PlayerState,
  tiles: readonly FarmTilePosition[],
  eventSink?: EventSink,
): { cut: FruitTree[]; farmOperation: FarmOperationResult } => {
  const keys = new Set(tiles.map(positionKey))
  const trees = player.fruitTrees ?? []
  const cut = trees.filter(tree => keys.has(positionKey(tree)))
  const farmOperation = commitFarmOperation(player, {
    kind: 'fruit-trees',
    trees: trees.filter(tree => !keys.has(positionKey(tree))),
    positions: cut,
  }, eventSink)
  return { cut, farmOperation }
}
