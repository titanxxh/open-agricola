import { getCardFullTreeWood, getCardHarvestFruitPerFullTree } from '../cards/card-rule-contributions'
import type { EventSink } from '../contract/events'
import type { FarmOperationResult, FarmTilePosition, FruitTree, PlayerState } from '../contract/types'
import { countTileWater } from './canals'
import { commitFarmOperation } from './farm-operations'
import { getNextConnectedPositions, positionKey } from './farmyard-geometry'
import { getUsableFarmyardTilePositions } from './farmyard-usage'

const PRINTED_FULL_TREE_WOOD = 4
const PRINTED_FRUIT_PER_FULL_TREE = 1

export const getFullTreeWood = (player: PlayerState): number => getCardFullTreeWood(player, PRINTED_FULL_TREE_WOOD)

export const isFullGrown = (player: PlayerState, { wood }: Pick<FruitTree, 'wood'>): boolean => wood >= getFullTreeWood(player)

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

const planGrowth = (
  player: PlayerState,
  levelsOf: (tree: FruitTree) => number,
  fruitPerFullTree = PRINTED_FRUIT_PER_FULL_TREE,
): FruitTreeGrowth => {
  const grown: FruitTree[] = []
  const planted = player.fruitTrees ?? []
  const full = planted.length > 0 ? getFullTreeWood(player) : PRINTED_FULL_TREE_WOOD
  let levels = 0
  let fruit = 0
  const trees = planted.map(tree => {
    const growth = levelsOf(tree)
    if (growth <= 0) return { ...tree }
    const next = { ...tree, wood: Math.max(tree.wood, Math.min(tree.wood + growth, full)) }
    if (tree.wood + growth > full) fruit += fruitPerFullTree
    if (next.wood > tree.wood) grown.push(next)
    levels += next.wood - tree.wood
    return next
  })
  return { trees, grown, levels, fruit }
}

const commitGrowth = (player: PlayerState, growth: FruitTreeGrowth, eventSink?: EventSink, sourceCardId?: string) => {
  if (growth.grown.length === 0) return undefined
  return commitFarmOperation(player, {
    kind: 'fruit-trees', trees: growth.trees, positions: growth.grown, ...(sourceCardId ? { sourceCardId } : {}),
  }, eventSink)
}

const waterOf = (player: PlayerState) => (tree: FruitTree): number => countTileWater(player, tree)

export const planFruitTreeGrowth = (player: PlayerState, { harvest = false }: { harvest?: boolean } = {}): FruitTreeGrowth =>
  planGrowth(player, waterOf(player), harvest ? getCardHarvestFruitPerFullTree(player, PRINTED_FRUIT_PER_FULL_TREE) : undefined)

export const hasGrowingFruitTrees = (player: PlayerState): boolean => {
  const { levels, fruit } = planFruitTreeGrowth(player)
  return levels > 0 || fruit > 0
}

export const growFruitTrees = (
  player: PlayerState,
  phase: { harvest: boolean },
  eventSink?: EventSink,
): FruitTreeGrowth => {
  const growth = planFruitTreeGrowth(player, phase)
  commitGrowth(player, growth, eventSink)
  return growth
}

export const growChosenFruitTrees = (
  player: PlayerState,
  tiles: readonly FarmTilePosition[],
  levels: number,
  sourceCardId?: string,
  eventSink?: EventSink,
): FruitTreeGrowth & { farmOperation?: FarmOperationResult } => {
  const chosen = new Set(tiles.map(positionKey))
  const growth = planGrowth(player, tree => chosen.has(positionKey(tree)) ? levels : 0)
  const farmOperation = commitGrowth(player, growth, eventSink, sourceCardId)
  return { ...growth, ...(farmOperation ? { farmOperation } : {}) }
}

export const plantFruitTrees = (
  player: PlayerState,
  trees: readonly FruitTree[],
  sourceCardId?: string,
  eventSink?: EventSink,
): FarmOperationResult => commitFarmOperation(player, {
  kind: 'fruit-trees',
  trees: [...(player.fruitTrees ?? []), ...trees],
  positions: trees,
  ...(sourceCardId ? { sourceCardId } : {}),
}, eventSink)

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
