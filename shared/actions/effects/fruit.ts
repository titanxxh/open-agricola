import type {
  ActionDefinition,
  ActionFlow,
  FarmTilePosition,
  InteractionRequest,
  PlayerState,
} from '../../contract/types'
import { getPlayerCookeryCards } from '../../cards/helpers/cookery'
import { keepConnectedPositions } from '../../domain/farmyard-geometry'
import { getUsableFarmyardTilePositions } from '../../domain/farmyard-usage'
import {
  cutFruitTrees,
  getFruitTreeTilesInReach,
  plantFruitTrees,
} from '../../domain/fruit-trees'
import { cuttingTreesRaisesScore } from '../../irrigation/tree-cutting'
import { farmTileRequest, readFarmTiles, refreshFarmTiles, requestFarmTiles, type FarmTileSelection } from '../helpers/farm-tile-request'
import { buildPayChild } from '../helpers/pay-child'
import { receiveFromFarmLeaf } from './receive'

const plantSelection = (player: PlayerState): FarmTileSelection => {
  const fruit = player.resources.fruit ?? 0
  const selectableTiles = getFruitTreeTilesInReach(player, fruit)
  return {
    selectionKind: 'farm-position',
    selectableTiles,
    minSelections: 1,
    maxSelections: Math.min(fruit, selectableTiles.length),
  }
}

const cutSelection = (player: PlayerState): FarmTileSelection => {
  const selectableTiles = (player.fruitTrees ?? []).map(({ row, col }) => ({ row, col }))
  return { selectionKind: 'farm-position', selectableTiles, minSelections: 1, maxSelections: selectableTiles.length }
}

const existingTrees = (player: PlayerState): FarmTilePosition[] =>
  (player.fruitTrees ?? []).map(({ row, col }) => ({ row, col }))

const plantRequest = (player: PlayerState): InteractionRequest =>
  farmTileRequest(plantSelection(player), existingTrees(player))

const cutRequest = (player: PlayerState): InteractionRequest => farmTileRequest(cutSelection(player))

export const plantFruitTreesAction: ActionDefinition = {
  id: 'plant-fruit-trees',
  nameKey: 'actions.plant-fruit-trees.name',
  descriptionKey: 'actions.plant-fruit-trees.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => plantSelection(player).maxSelections > 0,
  previewEffect: () => ({
    kind: 'unitCost',
    unit: 'fruitTree',
    actionNameKey: 'actions.plant-fruit-trees.name',
    resourcesPaid: { fruit: 1 },
  }),
  projectInteractionRequest: ({ player, afterAnytime }, request) =>
    afterAnytime ? refreshFarmTiles('plant-fruit-trees', plantSelection(player), plantRequest(player)) : { request },
  execute: ({ player }) => requestFarmTiles(plantRequest(player), plantSelection(player), 'actions.plant-fruit-trees.description'),
  resolveChoice: ({ player, space, sourceCard, eventSink }, _choice, payload) => {
    const selected = readFarmTiles(player, plantSelection(player), payload)
    if (!selected.ok) return { type: 'fail', errorKey: selected.errorKey, recoverable: true }
    const { tiles } = selected
    if (keepConnectedPositions(tiles, existingTrees(player)).length !== tiles.length) {
      return { type: 'fail', errorKey: 'FRUIT_TREES_NOT_CONNECTED', recoverable: true }
    }
    const paymentId = crypto.randomUUID()
    const usableBefore = getUsableFarmyardTilePositions(player).length
    const farmOperation = plantFruitTrees(player, tiles, eventSink)
    const releasesSpaces = getUsableFarmyardTilePositions(player).length > usableBefore - tiles.length
    eventSink?.emit<'farm.fruitTreesChanged'>({
      type: 'farm.fruitTreesChanged',
      actorPlayerId: player.id,
      targetPlayerId: player.id,
      sourceActionId: space.id,
      ...(sourceCard ? { sourceCardId: sourceCard } : {}),
      paymentId,
      change: 'plant',
      trees: tiles.map(({ row, col }) => ({ row, col, wood: 1 })),
    })
    for (const { row, col } of tiles) {
      eventSink?.emit<'resource.moved'>({
        type: 'resource.moved',
        sourceActionId: space.id,
        resources: { wood: 1 },
        from: { kind: 'supply' },
        to: { kind: 'field', playerId: player.id, row, col },
        reason: 'gain',
      })
    }
    return {
      type: 'flow',
      farmOperations: [farmOperation],
      flow: {
        type: 'seq',
        children: [
          buildPayChild({ cost: { fruit: tiles.length }, paymentId, sourceCard, sourceActionId: space.id }),
          ...(releasesSpaces
            ? [{ type: 'leaf' as const, actionId: 'plant-fruit-trees', optional: true, sourceCard }]
            : []),
        ],
      },
    }
  },
}

export const cutFruitTreesAction: ActionDefinition = {
  id: 'cut-fruit-trees',
  nameKey: 'actions.cut-fruit-trees.name',
  descriptionKey: 'actions.cut-fruit-trees.description',
  roundAvailable: 1,
  gainPerRound: {},
  anytime: true,
  canBeExecutedByPlayer: (_state, player) => (player.fruitTrees?.length ?? 0) > 0,
  canBeOfferedBeforeScoring: cuttingTreesRaisesScore,
  projectInteractionRequest: ({ player, afterAnytime }, request) =>
    afterAnytime ? refreshFarmTiles('cut-fruit-trees', cutSelection(player)) : { request },
  execute: ({ player }) => requestFarmTiles(cutRequest(player), cutSelection(player), 'actions.cut-fruit-trees.description'),
  resolveChoice: ({ player, eventSink }, _choice, payload) => {
    const selected = readFarmTiles(player, cutSelection(player), payload)
    if (!selected.ok) return { type: 'fail', errorKey: selected.errorKey, recoverable: true }
    const { cut, farmOperation } = cutFruitTrees(player, selected.tiles, eventSink)
    eventSink?.emit<'farm.fruitTreesChanged'>({
      type: 'farm.fruitTreesChanged',
      actorPlayerId: player.id,
      targetPlayerId: player.id,
      sourceActionId: 'cut-fruit-trees',
      change: 'cut',
      trees: cut,
    })
    return {
      type: 'flow',
      farmOperations: [farmOperation],
      flow: receiveFromFarmLeaf('cut-fruit-trees', cut.map(({ row, col, wood }) => ({ row, col, resources: { wood } }))),
    }
  },
}

const pressTrades = (fruit: number): ActionFlow[] =>
  Array.from({ length: fruit }, (_, index) => ({
    type: 'leaf',
    actionId: 'exchange',
    actionContext: {
      directTrade: { from: { fruit: index + 1 }, to: { cider: index + 1 }, sourceId: 'press-fruit' },
    },
  }))

const pressFruitFlow = (player: PlayerState): ActionFlow | undefined => {
  const trades = pressTrades(player.resources.fruit ?? 0)
  return trades.length > 1 ? { type: 'xor', children: trades } : trades[0]
}

export const pressFruitAction: ActionDefinition = {
  id: 'press-fruit',
  nameKey: 'actions.press-fruit.name',
  descriptionKey: 'actions.press-fruit.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) =>
    (player.resources.fruit ?? 0) > 0 && getPlayerCookeryCards(player).length > 0,
  previewEffect: () => ({ kind: 'resourceExchange', resourcesPaid: { fruit: 1 }, resourcesGained: { cider: 1 } }),
  execute: ({ player }) => {
    const flow = pressFruitFlow(player)
    return flow ? { type: 'flow', flow } : { type: 'fail', errorKey: 'log.actionNoExchange' }
  },
}
