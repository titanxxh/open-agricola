import { getFeedExchangeCatalog } from '../actions/effects/exchange'
import type { ActionHookRegistry } from '../actions/hooks'
import { BASIC_CONVERSION_SOURCE_ID } from '../cards/basic-conversion'
import type { GameState, PlayerState } from '../contract/types'
import { cutFruitTrees } from '../domain/fruit-trees'
import { computeScores } from '../domain/scoring'
import { computeHeatingRequirement } from '../moor/heating'

export const lacksHeatingMaterial = (state: GameState, player: PlayerState): boolean =>
  computeHeatingRequirement(state, player) > (player.resources.fuel ?? 0) + player.resources.wood

export const turnsWoodIntoFood = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): boolean =>
  getFeedExchangeCatalog(player, state, actionHooks).some(({ sourceId, from, to }) =>
    sourceId !== BASIC_CONVERSION_SOURCE_ID && (from.wood ?? 0) > 0 && (to.food ?? 0) > 0)

const scoreOf = (state: GameState, player: PlayerState): number => computeScores({
  ...state, players: state.players.map(entry => entry.id === player.id ? player : entry),
}).find(({ playerId }) => playerId === player.id)?.total ?? 0

const MAX_COMPARED_TREES = 8

const subsetsOf = <Item>(items: readonly Item[]): Item[][] =>
  items.reduce<Item[][]>((subsets, item) => [...subsets, ...subsets.map(subset => [...subset, item])], [[]])

export const cuttingTreesRaisesScore = (state: GameState, player: PlayerState): boolean => {
  const trees = player.fruitTrees ?? []
  if (trees.length === 0) return false
  if (trees.length > MAX_COMPARED_TREES) return true
  const current = scoreOf(state, player)
  return subsetsOf(trees).some(subset => {
    const trial = structuredClone(player)
    const { cut } = cutFruitTrees(trial, subset)
    trial.resources.wood += cut.reduce((sum, tree) => sum + tree.wood, 0)
    return scoreOf(state, trial) > current
  })
}
