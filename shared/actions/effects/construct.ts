import { commitRoomConstruction } from '../../domain/room-construction'
import type {
  ActionAvailabilityContext,
  ActionCostPreview,
  ActionDefinition,
  ActionExecutionContext,
  ActionMutationContext,
  ActionExecutionResult,
  ComplexCost,
  FarmTilePosition,
  Resource,
} from '../../contract/types'
import { PaymentSolver, describePaymentEffectPreview, type ConstructPaymentInput } from '../payment'
import { buildInternalPayChild } from '../helpers/pay-child'
import { playerBoard } from '../../domain'
import { areFarmTilesAllowed } from '../../domain/farmyard-interaction'
import { collectLockedFarmTileKeys } from '../../cards/card-effects'
import {
  addCardResourceGained,
  recordActionCostAttribution,
} from '../../cards/helpers/card-state'
import { incRoomsBuilt } from '../../session/stats'
import { collectFarmChoiceCostAdjustments } from '../../cards/card-listeners'
import { requireActionHookRegistry } from '../hooks'

type ConstructAvailabilityContext = ActionAvailabilityContext & {
  actionContext?: Record<string, unknown>
}

const readConstructActionContext = (
  context: ActionAvailabilityContext,
): Record<string, unknown> | undefined => {
  const actionContext = (context as ConstructAvailabilityContext).actionContext
  if (actionContext) return actionContext
  const paramsActionContext = context.params?.actionContext
  if (!paramsActionContext || typeof paramsActionContext !== 'object') return undefined
  return paramsActionContext as Record<string, unknown>
}

const constructPaymentInput = (
  context: ActionAvailabilityContext & Partial<ActionExecutionContext>,
): ConstructPaymentInput => {
  const actionContext = readConstructActionContext(context)
  const adjustments = context.actionHooks ? collectFarmChoiceCostAdjustments(
    requireActionHookRegistry(context.actionHooks), context.state, context.player, 'construct',
    context.params ?? {}, context.space, { sourceCard: context.sourceCard, actionContext },
  ) : { costs: context.costs, trades: context.costTrades, bonuses: context.costBonuses, paymentResourceProviders: context.paymentResourceProviders }
  return {
    state: context.state, player: context.player,
    costs: adjustments.costs, actionContext, adjustments,
  }
}

export const constructFarmSelection = (context: ActionAvailabilityContext) => {
  const { state, player } = context
  const actionContext = readConstructActionContext(context)
  const max = PaymentSolver.getRoomSelectionLimit({ player, actionContext })
  return playerBoard(state, state.players.indexOf(player)).farmInteraction.selectableTiles('room', { max, actionContext })
}

export const canAffordMultipleRooms = (context: ActionAvailabilityContext, maxSelections: number): boolean =>
  maxSelections >= 2 && PaymentSolver.canAffordRooms(constructPaymentInput(context), maxSelections, 2)

const canStartConstruct = (context: ActionAvailabilityContext, costs?: Partial<Resource>) => {
  const { maxSelections } = constructFarmSelection(context)
  if (!maxSelections) return false
  const input = constructPaymentInput({ ...context, costs })
  return PaymentSolver.canAffordRooms(input, maxSelections, 1)
}

const constructCostPreview: ActionCostPreview = {
  dependsOnHouseType: true,
  unitCost: 'room',
  getBaseCost: context => PaymentSolver.buildConstructCost({
    state: context.state, player: context.player, actionContext: readConstructActionContext(context), roomCount: 1,
  })?.unitFee ?? {},
  canExecute: canStartConstruct,
}

const positiveResources = (resources: Partial<Resource>): Partial<Resource> => {
  const result: Partial<Resource> = {}
  Object.entries(resources).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    result[key as keyof Resource] = value
  })
  return result
}

const addResource = (
  target: Partial<Resource>,
  key: keyof Resource,
  amount: number,
) => {
  if (amount <= 0) return
  target[key] = (target[key] ?? 0) + amount
}

const totalComplexCostResources = (cost: ComplexCost): Partial<Resource> => {
  const total: Partial<Resource> = {}
  const add = (resources: Partial<Resource> | undefined, multiplier = 1) => {
    if (!resources) return
    Object.entries(resources).forEach(([key, value]) => {
      if (typeof value !== 'number' || value <= 0) return
      addResource(total, key as keyof Resource, value * multiplier)
    })
  }
  add(cost.fee)
  cost.fees?.forEach((fee) => add(fee))
  add(cost.unitFee, cost.nb ?? 1)
  return total
}

const recordConstructCostAttribution = (
  ctx: ActionMutationContext,
  baseCost: ComplexCost,
  finalCost: ComplexCost,
  rooms: number,
) =>
  recordActionCostAttribution(
    ctx.player,
    ctx.costAttribution,
    totalComplexCostResources(baseCost),
    totalComplexCostResources(finalCost),
    rooms,
  )

const roomPlacementError = (context: ActionAvailabilityContext, rooms: FarmTilePosition[]): string | undefined => {
  const { state, player } = context
  if (!areFarmTilesAllowed(rooms, readConstructActionContext(context))) return 'log.buildRoomFail'
  const selection = playerBoard(state, state.players.indexOf(player)).farmyard.canBuildRoom(rooms, collectLockedFarmTileKeys(player))
  return selection.ok ? undefined : selection.code ?? 'log.action'
}

const resolveRoomSelection = (
  ctx: ActionMutationContext,
  rooms: FarmTilePosition[],
  paymentChoice: string | undefined,
): ActionExecutionResult => {
  const { player } = ctx
  const errorKey = roomPlacementError(ctx, rooms)
  if (errorKey) return { type: 'fail', errorKey, recoverable: true }

  const input = constructPaymentInput(ctx)
  const payment = PaymentSolver.resolveRoomPaymentSelection({ ...input, roomCount: rooms.length, paymentChoice })
  if (payment.type === 'request' && paymentChoice === undefined) {
    return {
      type: 'request',
      request: payment.request,
      promptKey: payment.promptKey,
      extraData: { actionContextWrite: { farmPayload: { rooms } } },
    }
  }
  if (payment.type !== 'selected') {
    return { type: 'fail', errorKey: 'log.buildRoomFail', recoverable: true }
  }
  const payCost = payment.cost
  const baseCost = PaymentSolver.buildConstructCost({ ...input, roomCount: rooms.length, costs: undefined, adjustments: undefined })
  if (!baseCost) return { type: 'fail', errorKey: 'log.buildRoomFail' }

  const farmOperation = commitRoomConstruction(ctx.state, player, rooms, ctx.sourceCard, ctx.eventSink)

  if (ctx.sourceCard && rooms.length > 0) {
    const houseType = player.houseType
    const roomKey =
      houseType === 'wood' ? 'roomWood'
      : houseType === 'clay' ? 'roomClay'
      : 'roomStone'
    addCardResourceGained(player, ctx.sourceCard, { [roomKey]: rooms.length })
  }
  const costAttributionSources = recordConstructCostAttribution(ctx, baseCost, payCost, rooms.length)
  incRoomsBuilt(player, rooms.length)
  ctx.eventSink?.emit<'farm.roomBuilt'>({
    type: 'farm.roomBuilt',
    actorPlayerId: player.id,
    targetPlayerId: player.id,
    newlyUsedTiles: farmOperation.newlyUsedTiles,
    rooms: rooms.map((room) => ({
      playerId: player.id,
      row: room.row,
      col: room.col,
      type: player.houseType,
    })),
  })
  const resourcesPaid = positiveResources(payment.solution.resourcesPaid)

  return {
    type: 'ok',
    farmOperations: [farmOperation],
    resourcesPaid,
    extraData: { builtRooms: rooms },
    internalChildren: {
      beforeHostListeners: [
        buildInternalPayChild({
          cost: payCost,
          costType: 'construct',
          optionPrefix: 'pay:room',
          paymentChoice,
          sourceCard: ctx.sourceCard,
          sourceActionId: ctx.space.id,
          candidateMetadataByFeeIndex: costAttributionSources.length > 0
            ? { 0: { originalFeeIndex: 0, sources: costAttributionSources } }
            : undefined,
        }),
      ],
    },
  }
}

export const constructAction: ActionDefinition = {
  id: 'construct',
  nameKey: 'actions.construct.name',
  descriptionKey: 'actions.construct.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) =>
    canStartConstruct({ ...context, state, player, actionHooks: context?.actionHooks }),
  costPreview: constructCostPreview,
  projectInteractionRequest: (context, request) => {
    const { state, player, actionContext } = context
    const farm = constructFarmSelection(context)
    if (request.kind === 'farm-select') return { request: { ...request, farm } }
    const payload = actionContext?.farmPayload
    if (request.kind !== 'choice' || !payload || typeof payload !== 'object' || !('rooms' in payload) || !Array.isArray(payload.rooms)) return { request }
    const rooms = payload.rooms.filter((tile): tile is FarmTilePosition =>
      tile !== null && typeof tile === 'object' && typeof tile.row === 'number' && typeof tile.col === 'number')
    if (rooms.length !== payload.rooms.length) return { request }
    const input = constructPaymentInput(context)
    const cost = rooms.length > 0 && rooms.length <= farm.maxSelections && !roomPlacementError(context, rooms)
      ? PaymentSolver.buildConstructCost({ ...input, roomCount: rooms.length }) : undefined
    const solutions = cost ? PaymentSolver.computeOptions(state, state.players.indexOf(player), cost, { actionId: 'construct', costType: 'construct' }) : []
    if (solutions.length > 0) {
      const payment = PaymentSolver.buildPaymentChoiceResult(solutions, 'pay:room')
      return { request: payment.type === 'request' && payment.request.kind === 'choice' ? { ...payment.request, requiresExplicitChoice: true } : request }
    }
    return {
      request: { kind: 'farm-select', farm, options: [{ value: 'confirm', labelKey: 'ui.interactionRoomConfirm' }] },
      promptKey: 'ui.interactionRoomSelect',
    }
  },
  previewEffect: context => {
    if (context.previewMode === 'base') return { kind: 'unitCost', unit: 'room', resourcesPaid: constructCostPreview.getBaseCost(context), actionNameKey: 'actions.construct.name' }
    const { maxSelections } = constructFarmSelection(context)
    const quotes = PaymentSolver.affordableRoomPayments(constructPaymentInput(context), maxSelections)
    return {
      kind: 'actionCosts',
      actionNameKey: 'actions.construct.name',
      options: Array.from(quotes, ({ amount, cost, solutions }) => ({
        amount,
        paymentOptions: solutions.map(solution => describePaymentEffectPreview(solution, false, { paymentResourceProviders: cost.paymentResourceProviders })),
      })),
    }
  },
  execute: (context): ActionExecutionResult => {
    const farm = constructFarmSelection(context)
    if (!farm.maxSelections) return { type: 'fail', errorKey: 'log.buildRoomFail', recoverable: true }
    const onlyTile = farm.selectableTiles.length === 1 ? farm.selectableTiles[0] : undefined
    if (readConstructActionContext(context)?.autoResolveSingleSelection === true && farm.maxSelections === 1 && onlyTile) {
      return resolveRoomSelection(context, [onlyTile], undefined)
    }
    return {
      type: 'request',
      request: { kind: 'farm-select', farm, options: [{ value: 'confirm', labelKey: 'ui.interactionRoomConfirm' }] },
      promptKey: 'ui.interactionRoomSelect',
    }
  },
  resolveChoice: (ctx, choice, payload): ActionExecutionResult => {
    if (choice === 'cancel') {
      return {
        type: 'fail',
        errorKey: 'log.buildRoomFail',
        recoverable: true,
      }
    }

    if (choice.startsWith('pay:room:')) {
      const farmPayload = ctx.actionContext?.farmPayload as
        | { rooms?: FarmTilePosition[] }
        | undefined
      const rooms = farmPayload?.rooms
      if (!Array.isArray(rooms) || rooms.length === 0) {
        return { type: 'fail', errorKey: 'log.buildRoomFail' }
      }
      return resolveRoomSelection(ctx, rooms, choice)
    }

    if (payload && choice === 'confirm') {
      const rooms = (payload as { rooms?: FarmTilePosition[] }).rooms
      if (!Array.isArray(rooms) || rooms.length === 0) {
        return { type: 'fail', errorKey: 'NO_SELECTION', recoverable: true }
      }
      return resolveRoomSelection(ctx, rooms, undefined)
    }

    return { type: 'fail', errorKey: 'log.buildRoomFail', recoverable: true }
  },
}
