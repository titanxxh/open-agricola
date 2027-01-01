import type { FarmTilePosition, FruitTree } from '../../contract/types'
import { positionKey } from '../../domain/farmyard-geometry'
import { createEventQuery } from '../../events/query'
import type { CardListenerContext } from '../card-listeners'
import { getActionFarmOperations } from './farmyard-events'

export const getCutFruitTrees = (
  { ownActionEvents, actionEvents }: Pick<CardListenerContext, 'ownActionEvents' | 'actionEvents'>,
): FruitTree[] => createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('resource.moved')
  .flatMap(({ sourceActionId, from, resources }) => sourceActionId === 'cut-fruit-trees' && from.kind === 'field'
    ? [{ row: from.row, col: from.col, wood: resources.wood ?? 0 }] : [])

export const wasCutByCard = (
  { transactionEvents }: Pick<CardListenerContext, 'transactionEvents'>, tree: FarmTilePosition, cardId: string,
): boolean => createEventQuery(transactionEvents).has('farm.fruitTreesChanged', ({ change, trees, sourceCardId }) =>
  change === 'cut' && sourceCardId === cardId && trees.some(cut => positionKey(cut) === positionKey(tree)))

export const getPlantedFruitTreeTiles = (context: Pick<CardListenerContext, 'player' | 'result'>): FarmTilePosition[] =>
  (getActionFarmOperations(context) ?? []).flatMap(({ kind, playerId, positions }) =>
    kind === 'fruit-trees' && playerId === context.player.id ? positions.map(({ row, col }) => ({ row, col })) : [])
