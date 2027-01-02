import type {
  ActionAvailabilityContext,
  ActionDefinition,
  ActionExecutionResult,
  ActionFlow,
  ActionMutationContext,
  ChoiceEffectPreview,
  FarmTilePosition,
  FruitTree,
  InteractionRequest,
  PlayerState,
} from '../../contract/types'
import { getPlayerCookeryCards } from '../../cards/helpers/cookery'
import { keepConnectedPositions, positionKey } from '../../domain/farmyard-geometry'
import { readAllowedFarmTileKeys } from '../../domain/farmyard-interaction'
import { getUsableFarmyardTilePositions } from '../../domain/farmyard-usage'
import {
  cutFruitTrees,
  getFruitTreeTilesInReach,
  growChosenFruitTrees,
  isFullGrown,
  plantFruitTrees,
} from '../../domain/fruit-trees'
import { cuttingTreesRaisesScore } from '../../irrigation/tree-cutting'
import { farmTileRequest, readFarmTiles, refreshFarmTiles, requestFarmTiles, type FarmTileSelection } from '../helpers/farm-tile-request'
import { buildPayChild } from '../helpers/pay-child'
import {
  baseUnitCost, countAffordableUnits, describeUnitPayments, quoteUnits, readUnitLimit, recordUnitDiscount, refreshUnitPayment, settleUnitPayment, type UnitPurchase, type UnitPurchaseContext,
} from '../helpers/unit-purchase'
import { receiveFromFarmLeaf } from './receive'

const plantPurchase: UnitPurchase = { actionId: 'plant-fruit-trees', optionPrefix: 'pay:fruit-trees', unitCost: { fruit: 1 } }
const growPurchase: UnitPurchase = { actionId: 'grow-fruit-trees', optionPrefix: 'pay:tree-growth', unitCost: {} }

type TreeContext = Pick<ActionAvailabilityContext, 'state' | 'player'>
  & Partial<Pick<ActionMutationContext, 'space' | 'sourceCard' | 'actionHooks' | 'params' | 'actionContext'>>

const previewTreePrice = (purchase: UnitPurchase, context: UnitPurchaseContext): ChoiceEffectPreview => {
  const max = readUnitLimit(context)
  return {
    kind: 'unitCost',
    unit: 'fruitTree',
    actionNameKey: `actions.${purchase.actionId}.name`,
    resourcesPaid: baseUnitCost(purchase, context, 1) ?? {},
    ...(max === undefined ? {} : { max }),
  }
}

const readLimit = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : Infinity

const readPositiveInteger = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback

const keepAllowed = (tiles: FarmTilePosition[], actionContext?: Record<string, unknown>): FarmTilePosition[] => {
  const allowed = readAllowedFarmTileKeys(actionContext)
  return allowed ? tiles.filter(tile => allowed.has(positionKey(tile))) : tiles
}

const tileSelection = (selectableTiles: FarmTilePosition[], max: number): FarmTileSelection => ({
  selectionKind: 'farm-position',
  selectableTiles,
  minSelections: 1,
  maxSelections: Math.min(max, selectableTiles.length),
})

const plantSelection = (context: TreeContext): FarmTileSelection => {
  const { player, actionContext } = context
  const room = getUsableFarmyardTilePositions(player).length
  const max = countAffordableUnits(plantPurchase, context, Math.min(room, readUnitLimit(context) ?? room))
  return tileSelection(keepAllowed(getFruitTreeTilesInReach(player, max), actionContext), max)
}

const existingTrees = (player: PlayerState): FarmTilePosition[] =>
  (player.fruitTrees ?? []).map(({ row, col }) => ({ row, col }))

const cutSelection = ({ player, actionContext }: TreeContext): FarmTileSelection =>
  tileSelection(keepAllowed(existingTrees(player), actionContext), readLimit(actionContext?.max))

const growSelection = (context: TreeContext): FarmTileSelection => {
  const { player, actionContext } = context
  const tiles = keepAllowed((player.fruitTrees ?? [])
    .filter(tree => actionContext?.growingOnly !== true || !isFullGrown(player, tree))
    .map(({ row, col }) => ({ row, col })), actionContext)
  const limit = Math.min(tiles.length, readLimit(actionContext?.max), readUnitLimit(context) ?? Infinity)
  return tileSelection(tiles, countAffordableUnits(growPurchase, context, limit))
}

const plantRequest = (context: TreeContext): InteractionRequest =>
  farmTileRequest(plantSelection(context), existingTrees(context.player))

const onlyTile = ({ selectableTiles, maxSelections }: FarmTileSelection, actionContext?: Record<string, unknown>): FarmTilePosition | undefined =>
  actionContext?.autoResolveSingleSelection === true && maxSelections === 1 && selectableTiles.length === 1 ? selectableTiles[0] : undefined

const tilesAwaitingPayment = (actionContext?: Record<string, unknown>): Record<string, unknown> =>
  ({ positions: (actionContext?.farmPayload as { trees?: unknown } | undefined)?.trees })

const readPlanting = (context: TreeContext, payload: Record<string, unknown> | undefined): ReturnType<typeof readFarmTiles> => {
  const selected = readFarmTiles(context.player, plantSelection(context), payload)
  if (!selected.ok) return selected
  return keepConnectedPositions(selected.tiles, existingTrees(context.player)).length === selected.tiles.length
    ? selected
    : { ok: false, errorKey: 'FRUIT_TREES_NOT_CONNECTED' }
}

const readGrowing = (context: TreeContext, payload: Record<string, unknown> | undefined): ReturnType<typeof readFarmTiles> =>
  readFarmTiles(context.player, growSelection(context), payload)

const countTilesToPay = (selected: ReturnType<typeof readFarmTiles>): number | undefined => selected.ok ? selected.tiles.length : undefined

const plantOn = (context: ActionMutationContext, tiles: FarmTilePosition[], choice?: string): ActionExecutionResult => {
  const { player, space, sourceCard, actionContext, eventSink } = context
  const paymentId = crypto.randomUUID()
  const payment = settleUnitPayment(plantPurchase, context, tiles.length, { choice, paymentId, farmPayload: { trees: tiles } })
  if (payment.type !== 'selected') return payment
  const wood = readPositiveInteger(actionContext?.treeLevel, 1)
  const trees: FruitTree[] = tiles.map(({ row, col }) => ({ row, col, wood }))
  const usableBefore = getUsableFarmyardTilePositions(player).length
  const farmOperation = plantFruitTrees(player, trees, sourceCard, eventSink)
  const releasesSpaces = getUsableFarmyardTilePositions(player).length > usableBefore - tiles.length
  recordUnitDiscount(player, payment.quote)
  eventSink?.emit<'farm.fruitTreesChanged'>({
    type: 'farm.fruitTreesChanged',
    actorPlayerId: player.id,
    targetPlayerId: player.id,
    sourceActionId: space.id,
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    paymentId,
    change: 'plant',
    trees,
  })
  for (const { row, col } of tiles) {
    eventSink?.emit<'resource.moved'>({
      type: 'resource.moved',
      sourceActionId: space.id,
      resources: { wood },
      from: { kind: 'supply' },
      to: { kind: 'field', playerId: player.id, row, col },
      reason: 'gain',
    })
  }
  const plantsOn = releasesSpaces && readUnitLimit(context) === undefined && !readAllowedFarmTileKeys(actionContext)
  const children: ActionFlow[] = [
    ...(payment.payChild ? [buildPayChild(payment.payChild)] : []),
    ...(plantsOn ? [{
      type: 'leaf' as const, actionId: 'plant-fruit-trees', optional: true, sourceCard,
      actionContext: { spentTrades: payment.spentTrades, ...(actionContext?.sourceLocation ? { sourceLocation: actionContext.sourceLocation } : {}) },
    }] : []),
  ]
  return children.length > 0
    ? { type: 'flow', farmOperations: [farmOperation], flow: { type: 'seq', children } }
    : { type: 'ok', farmOperations: [farmOperation] }
}

export const plantFruitTreesAction: ActionDefinition = {
  id: 'plant-fruit-trees',
  nameKey: 'actions.plant-fruit-trees.name',
  descriptionKey: 'actions.plant-fruit-trees.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => plantSelection({ ...context, state, player }).maxSelections > 0,
  previewEffect: context => context.previewMode !== 'base' && quoteUnits(plantPurchase, context, 1)?.paymentCost.trades
    ? {
        kind: 'actionCosts',
        actionNameKey: 'actions.plant-fruit-trees.name',
        options: Array.from({ length: plantSelection(context).maxSelections }, (_, index) =>
          describeUnitPayments(plantPurchase, context, index + 1)),
      }
    : previewTreePrice(plantPurchase, context),
  projectInteractionRequest: (context, request) => {
    if (!context.afterAnytime) return { request }
    return request.kind === 'choice'
      ? { request: refreshUnitPayment(plantPurchase, context, countTilesToPay(readPlanting(context, tilesAwaitingPayment(context.actionContext))), request) }
      : refreshFarmTiles('plant-fruit-trees', plantSelection(context), plantRequest(context))
  },
  execute: context => {
    const selection = plantSelection(context)
    const tile = onlyTile(selection, context.actionContext)
    return tile ? plantOn(context, [tile]) : requestFarmTiles(plantRequest(context), selection, 'actions.plant-fruit-trees.description')
  },
  resolveChoice: (context, choice, payload) => {
    const paying = choice.startsWith(`${plantPurchase.optionPrefix}:`)
    const selected = readPlanting(context, paying ? tilesAwaitingPayment(context.actionContext) : payload)
    return selected.ok
      ? plantOn(context, selected.tiles, paying ? choice : undefined)
      : { type: 'fail', errorKey: selected.errorKey, recoverable: true }
  },
}

const cutOn = ({ player, sourceCard, eventSink }: ActionMutationContext, tiles: FarmTilePosition[]): ActionExecutionResult => {
  const { cut, farmOperation } = cutFruitTrees(player, tiles, eventSink)
  eventSink?.emit<'farm.fruitTreesChanged'>({
    type: 'farm.fruitTreesChanged',
    actorPlayerId: player.id,
    targetPlayerId: player.id,
    sourceActionId: 'cut-fruit-trees',
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    change: 'cut',
    trees: cut,
  })
  return {
    type: 'flow',
    farmOperations: [farmOperation],
    flow: receiveFromFarmLeaf('cut-fruit-trees', cut.map(({ row, col, wood }) => ({ row, col, resources: { wood } }))),
  }
}

export const cutFruitTreesAction: ActionDefinition = {
  id: 'cut-fruit-trees',
  nameKey: 'actions.cut-fruit-trees.name',
  descriptionKey: 'actions.cut-fruit-trees.description',
  roundAvailable: 1,
  gainPerRound: {},
  anytime: true,
  canBeExecutedByPlayer: (state, player, context) =>
    cutSelection({ state, player, actionContext: context?.actionContext }).maxSelections > 0,
  canBeOfferedBeforeScoring: cuttingTreesRaisesScore,
  projectInteractionRequest: (context, request) =>
    context.afterAnytime ? refreshFarmTiles('cut-fruit-trees', cutSelection(context)) : { request },
  execute: context => {
    const selection = cutSelection(context)
    const tile = onlyTile(selection, context.actionContext)
    return tile ? cutOn(context, [tile]) : requestFarmTiles(farmTileRequest(selection), selection, 'actions.cut-fruit-trees.description')
  },
  resolveChoice: (context, _choice, payload) => {
    const selected = readFarmTiles(context.player, cutSelection(context), payload)
    return selected.ok ? cutOn(context, selected.tiles) : { type: 'fail', errorKey: selected.errorKey, recoverable: true }
  },
}

const growOn = (context: ActionMutationContext, tiles: FarmTilePosition[], choice?: string): ActionExecutionResult => {
  const { player, sourceCard, actionContext, eventSink } = context
  const paymentId = crypto.randomUUID()
  const payment = settleUnitPayment(growPurchase, context, tiles.length, { choice, paymentId, farmPayload: { trees: tiles } })
  if (payment.type !== 'selected') return payment
  const levels = readPositiveInteger(actionContext?.levels, 1)
  const { grown, levels: added, fruit, farmOperation } = growChosenFruitTrees(player, tiles, levels, sourceCard, eventSink)
  recordUnitDiscount(player, payment.quote)
  if (grown.length > 0) eventSink?.emit<'farm.fruitTreesChanged'>({
    type: 'farm.fruitTreesChanged',
    actorPlayerId: player.id,
    targetPlayerId: player.id,
    sourceActionId: 'grow-fruit-trees',
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    ...(payment.payChild ? { paymentId } : {}),
    change: 'grow',
    trees: grown,
    levels: added,
  })
  const farmOperations = farmOperation ? { farmOperations: [farmOperation] } : {}
  const children: ActionFlow[] = [
    ...(payment.payChild ? [buildPayChild(payment.payChild)] : []),
    ...(fruit > 0 ? [{
      type: 'leaf' as const, actionId: 'gain', sourceCard, params: { fruit }, actionContext: { yieldSource: 'fruitTree' },
    }] : []),
  ]
  return children.length > 0
    ? { type: 'flow', ...farmOperations, flow: { type: 'seq', children } }
    : { type: 'ok', ...farmOperations }
}

export const growFruitTreesAction: ActionDefinition = {
  id: 'grow-fruit-trees',
  nameKey: 'actions.grow-fruit-trees.name',
  descriptionKey: 'actions.grow-fruit-trees.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => growSelection({ ...context, state, player }).maxSelections > 0,
  previewEffect: context => previewTreePrice(growPurchase, context),
  projectInteractionRequest: (context, request) => {
    if (!context.afterAnytime) return { request }
    return request.kind === 'choice'
      ? { request: refreshUnitPayment(growPurchase, context, countTilesToPay(readGrowing(context, tilesAwaitingPayment(context.actionContext))), request) }
      : refreshFarmTiles('grow-fruit-trees', growSelection(context))
  },
  execute: context => {
    const selection = growSelection(context)
    const tile = onlyTile(selection, context.actionContext)
    return tile ? growOn(context, [tile]) : requestFarmTiles(farmTileRequest(selection), selection, 'actions.grow-fruit-trees.description')
  },
  resolveChoice: (context, choice, payload) => {
    const paying = choice.startsWith(`${growPurchase.optionPrefix}:`)
    const selected = readGrowing(context, paying ? tilesAwaitingPayment(context.actionContext) : payload)
    return selected.ok
      ? growOn(context, selected.tiles, paying ? choice : undefined)
      : { type: 'fail', errorKey: selected.errorKey, recoverable: true }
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
