import { commitFarmOperation } from '../../domain/farm-operations'
import type {
  ActionAvailabilityContext,
  ActionCostPreview,
  ActionDefinition,
  ActionMutationContext,
  ActionExecutionResult,
  FarmTilePosition,
  PlayerState,
  Resource,
} from '../../contract/types'
import { getFarmyardTilePositions, positionKey } from '../../domain/farm'
import type { PlowAdjacencyPolicy, PlowValidationOptions } from '../../domain/farmyard'
import { canExecuteWithCostPreview } from '../helpers/cost-preview'
import { playerBoard } from '../../domain'
import { collectLockedFarmTileKeys } from '../../cards/card-effects'
import { areFarmTilesAllowed, readAllowedFarmTileKeys } from '../../domain/farmyard-interaction'
import { addCardResourceGained, recordActionCostAttribution } from '../../cards/helpers/card-state'
import { PaymentSolver } from '../payment'
import { collectFarmChoiceCostAdjustments } from '../../cards/card-listeners'
import { requireActionHookRegistry } from '../hooks'
import { winterPlowFoodCost } from '../../seasons/rules'
import type { CardPayment } from '../../contract/events'

const getOccupiedKeys = (player: PlayerState) => {
  const keys = new Set<string>()
  player.roomTiles.forEach((tile) => keys.add(positionKey(tile)))
  player.fields.forEach((field) =>
    keys.add(positionKey({ row: field.row, col: field.col })),
  )
  player.farmTerrain?.forEach((tile) => keys.add(positionKey(tile)))
  player.stableTiles.forEach((tile) => keys.add(positionKey(tile)))
  player.pastures.forEach((pasture) => {
    pasture.tiles.forEach((tile) => keys.add(positionKey(tile)))
  })
  return keys
}

const isAdjacentToField = (
  position: FarmTilePosition,
  fieldKeys: Set<string>,
) => {
  const deltas = [
    { dr: -1, dc: 0 },
    { dr: 1, dc: 0 },
    { dr: 0, dc: -1 },
    { dr: 0, dc: 1 },
  ]
  return deltas.some((delta) =>
    fieldKeys.has(`${position.row + delta.dr}-${position.col + delta.dc}`),
  )
}

export const getPlowableTiles = (
  player: PlayerState,
  options: PlowValidationOptions = {},
) => {
  const occupied = getOccupiedKeys(player)
  const lockedKeys = collectLockedFarmTileKeys(player)
  const fieldKeys = new Set(
    player.fields.map((field) =>
      positionKey({ row: field.row, col: field.col }),
    ),
  )
  if (fieldKeys.size === 0 || options.adjacencyPolicy === 'ignore') {
    return getFarmyardTilePositions(player).filter((pos) => {
      const key = positionKey(pos)
      return !occupied.has(key) && !lockedKeys.has(key)
    })
  }
  return getFarmyardTilePositions(player).filter((pos) => {
    const key = positionKey(pos)
    if (occupied.has(key)) return false
    if (lockedKeys.has(key)) return false
    const adjacent = isAdjacentToField(pos, fieldKeys)
    if (options.adjacencyPolicy === 'notAdjacentToFields') return !adjacent
    return adjacent
  })
}

const plowCostPreview: ActionCostPreview = {
  isStructurallyPossible: (context) =>
    getAvailablePlowTiles(context.player, readPlowActionContext(context)).length > 0,
  getBaseCost: (context) =>
    resolvePlowCost(readPlowActionContext(context), undefined) ?? {},
  canExecute: (context, costs) => {
    const actionContext = readPlowActionContext(context)
    if (getAvailablePlowTiles(context.player, actionContext).length === 0) return false
    return canPayPlowCost(context.player, actionContext, costs)
  },
}

type PlowAvailabilityContext = ActionAvailabilityContext & {
  actionContext?: Record<string, unknown>
}

const readPlowActionContext = (
  context: ActionAvailabilityContext,
): Record<string, unknown> | undefined => {
  const actionContext = (context as PlowAvailabilityContext).actionContext
  if (actionContext) return actionContext
  const paramsActionContext = context.params?.actionContext
  if (!paramsActionContext || typeof paramsActionContext !== 'object') return undefined
  return paramsActionContext as Record<string, unknown>
}

const isFarmTilePosition = (value: unknown): value is FarmTilePosition => {
  if (!value || typeof value !== 'object') return false
  const tile = value as Partial<FarmTilePosition>
  return typeof tile.row === 'number' && typeof tile.col === 'number'
}

const readPlowValidationOptions = (
  actionContext: Record<string, unknown> | undefined,
): PlowValidationOptions => {
  const rawPolicy = actionContext?.adjacencyPolicy
  const adjacencyPolicy: PlowAdjacencyPolicy =
    rawPolicy === 'ignore' || actionContext?.unrestricted === true
      ? 'ignore'
      : rawPolicy === 'notAdjacentToFields'
        ? 'notAdjacentToFields'
        : 'default'
  return { adjacencyPolicy }
}

const getAvailablePlowTiles = (
  player: PlayerState,
  actionContext: Record<string, unknown> | undefined,
) => {
  const plowableTiles = getPlowableTiles(player, readPlowValidationOptions(actionContext))
  const allowedKeys = readAllowedFarmTileKeys(actionContext)
  return allowedKeys ? plowableTiles.filter((tile) => allowedKeys.has(positionKey(tile))) : plowableTiles
}

const isPlowTileAllowed = (
  tile: unknown,
  actionContext: Record<string, unknown> | undefined,
): tile is FarmTilePosition => {
  if (!isFarmTilePosition(tile)) return false
  return areFarmTilesAllowed([tile], actionContext)
}

const resolvePlowCost = (
  actionContext: Record<string, unknown> | undefined,
  costs: Partial<Resource> | undefined,
) => PaymentSolver.resolveUnitCostWithDelta({}, PaymentSolver.readExactCost(actionContext), costs, 1)

const canPayPlowCost = (
  player: PlayerState,
  actionContext: Record<string, unknown> | undefined,
  costs: Partial<Resource> | undefined,
) => {
  const cost = resolvePlowCost(actionContext, costs)
  return !!cost && PaymentSolver.canAffordTypedFlatCost(player, cost, 'plow')
}

const payablePlowTiles = (
  player: PlayerState,
  actionContext: Record<string, unknown> | undefined,
  costs: Partial<Resource> | undefined,
) => canPayPlowCost(player, actionContext, costs) ? getAvailablePlowTiles(player, actionContext) : []

const sanitizePayableCost = (
  cost: Partial<Resource> | undefined,
): Partial<Resource> => {
  const payable: Partial<Resource> = {}
  Object.entries(cost ?? {}).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    payable[key as keyof Resource] = value
  })
  return payable
}


const finalizePlow = (
  ctx: ActionMutationContext,
  tile: FarmTilePosition,
  paymentChoice: string | undefined,
): ActionExecutionResult => {
  const lockedKeys = collectLockedFarmTileKeys(ctx.player)
  const idx = ctx.state.players.indexOf(ctx.player)
  const validated = playerBoard(ctx.state, idx).farmyard.canPlow(
    tile,
    lockedKeys,
    readPlowValidationOptions(ctx.actionContext),
  )
  if (!validated.ok) return { type: 'fail', errorKey: validated.error?.code ?? 'log.action' }
  const resolvedCost = resolvePlowCost(ctx.actionContext, ctx.costs)
  if (!resolvedCost) return { type: 'fail', errorKey: 'log.action' }
  const plowCost = sanitizePayableCost(resolvedCost)
  const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
    validated.player as unknown as PlayerState,
    plowCost,
    'pay:plow',
    paymentChoice,
    { type: 'fail', errorKey: 'log.action' },
    'plow',
    ctx.state,
  )
  if (payment.type !== 'selected') {
    return { type: 'fail', errorKey: 'log.action', recoverable: payment.type === 'fail' && payment.recoverable === true }
  }
  const nextPlayer = JSON.parse(JSON.stringify(validated.player)) as PlayerState
  PaymentSolver.executeResolvedTypedFlatPayment(nextPlayer, payment, 'plow', ctx.state)
  const resourcesPaid = sanitizePayableCost(payment.solution.resourcesPaid)
  const winterFood = winterPlowFoodCost(ctx.state)
  const withoutWinter = resolvePlowCost(ctx.actionContext, {
    ...ctx.costs, food: (ctx.costs?.food ?? 0) - winterFood,
  })
  const addedFood = Math.max(0, (plowCost.food ?? 0) - (withoutWinter?.food ?? 0))
  const publicPayment: CardPayment = {
    resources: resourcesPaid,
    ...(addedFood > 0 ? { seasonalAdjustments: [{ season: 'winter', resources: { food: addedFood } }] } : {}),
  }
  const farmOperation = commitFarmOperation(ctx.player, { kind: 'plow', position: tile, preparedPlayer: nextPlayer, sourceCardId: ctx.sourceCard }, ctx.eventSink)
  recordActionCostAttribution(
    ctx.player,
    ctx.costAttribution,
    resolvePlowCost(ctx.actionContext, undefined) ?? {},
    resolvedCost,
  )
  if (ctx.sourceCard) {
    addCardResourceGained(ctx.player, ctx.sourceCard, { field: 1 })
  }
  ctx.eventSink?.emit<'farm.fieldPlowed'>({
    type: 'farm.fieldPlowed',
    sourceActionId: ctx.space.id,
    newlyUsedTiles: farmOperation.newlyUsedTiles,
    fields: [{ playerId: ctx.player.id, row: tile.row, col: tile.col }],
    ...(Object.keys(resourcesPaid).length > 0 || addedFood > 0 ? { payment: publicPayment } : {}),
  })
  return {
    type: 'ok',
    farmOperations: [farmOperation],
    resourcesPaid,
    extraData: { plowedTile: tile },
  }
}

export const plowAction: ActionDefinition = {
  id: 'plow',
  nameKey: 'actions.plow.name',
  descriptionKey: 'actions.plow.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) =>
    canExecuteWithCostPreview(
      plowCostPreview,
      { state, player, actionContext: context?.actionContext } as PlowAvailabilityContext,
    ),
  isAlreadySatisfied: ({ player, transactionEvents }) =>
    transactionEvents.some((event) =>
      event.type === 'farm.fieldPlowed'
      && event.fields.some((field) => field.playerId === player.id),
    ),
  costPreview: plowCostPreview,
  projectInteractionRequest: ({ state, player, space, params, sourceCard, actionContext, actionHooks, afterAnytime }, request) => {
    if (!afterAnytime || request.kind !== 'farm-select' || request.farm.farmType !== 'plow') return { request }
    const { costs } = collectFarmChoiceCostAdjustments(requireActionHookRegistry(actionHooks), state, player, 'plow', params ?? {}, space, { sourceCard, actionContext })
    return { request: { ...request, farm: { ...request.farm, selectableTiles: payablePlowTiles(player, actionContext, costs) } } }
  },
  execute: ({ player, actionContext, costs }): ActionExecutionResult => {
    const selectableTiles = payablePlowTiles(player, actionContext, costs)
    return {
      type: 'request',
      request: {
        kind: 'farm-select',
        farm: { farmType: 'plow', selectableTiles },
        options: [
          { value: 'confirm', labelKey: 'ui.interactionPlowConfirm' },
        ],
      },
      promptKey: 'ui.interactionPlowSelect',
    }
  },
  resolveChoice: (ctx, choice, payload): ActionExecutionResult => {
    if (choice === 'cancel') {
      return { type: 'fail', errorKey: 'log.action', recoverable: true }
    }

    const lockedKeys = collectLockedFarmTileKeys(ctx.player)

    const idx = ctx.state.players.indexOf(ctx.player)
    if (choice.startsWith('pay:plow:')) {
      const farmPayload = ctx.actionContext?.farmPayload as
        | { tile?: unknown }
        | undefined
      const tile = farmPayload?.tile
      if (!isPlowTileAllowed(tile, ctx.actionContext)) return { type: 'fail', errorKey: 'log.action', recoverable: true }
      const validated = playerBoard(ctx.state, idx).farmyard.canPlow(
        tile,
        lockedKeys,
        readPlowValidationOptions(ctx.actionContext),
      )
      if (!validated.ok) {
        return { type: 'fail', errorKey: validated.error?.code ?? 'log.action', recoverable: true }
      }
      return finalizePlow(ctx, tile, choice)
    }

    if (payload && choice === 'confirm') {
      const tile = (payload as { tile?: unknown }).tile
      if (!isPlowTileAllowed(tile, ctx.actionContext)) return { type: 'fail', errorKey: 'log.action', recoverable: true }
      const validated = playerBoard(ctx.state, idx).farmyard.canPlow(
        tile,
        lockedKeys,
        readPlowValidationOptions(ctx.actionContext),
      )
      if (!validated.ok) {
        return { type: 'fail', errorKey: validated.error?.code ?? 'log.action', recoverable: true }
      }
      const selectedTile = tile as FarmTilePosition
      const resolvedCost = resolvePlowCost(ctx.actionContext, ctx.costs)
      if (!resolvedCost) return { type: 'fail', errorKey: 'log.action', recoverable: true }
      const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
        validated.player as unknown as PlayerState,
        sanitizePayableCost(resolvedCost),
        'pay:plow',
        undefined,
        { type: 'fail', errorKey: 'log.action', recoverable: true },
        'plow',
        ctx.state,
      )
      if (payment.type === 'request') {
        return {
          type: 'request',
          request: payment.request,
          promptKey: payment.promptKey,
          extraData: {
            actionContextWrite: { farmPayload: { tile: selectedTile } },
          },
        }
      }
      if (payment.type === 'fail') {
        return { type: 'fail', errorKey: 'log.action', recoverable: true }
      }
      return finalizePlow(ctx, selectedTile, undefined)
    }

    return { type: 'fail', errorKey: 'log.action', recoverable: true }
  },
}
