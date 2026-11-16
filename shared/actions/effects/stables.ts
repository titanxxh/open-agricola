import { getStandingSpecialStableCount } from '../../domain/stables'
import { commitFarmOperation } from '../../domain/farm-operations'
import { requireActionHookRegistry } from '../hooks'
import type {
  ActionCostAttribution,
  ActionAvailabilityContext,
  ActionCostPreview,
  ActionDefinition,
  ActionExecutionContext,
  ActionMutationContext,
  ActionExecutionResult,
  ComplexCost,
  FarmTilePosition,
  PlayerState,
  Resource,
} from '../../contract/types'
import type { FarmStableBuiltEvent } from '../../contract/events'
import { readSeasonalGrant } from '../../contract/seasonal-grant'
import { positionKey } from '../../domain/farm'
import { stableWoodCost } from './fencing'
import { canExecuteWithCostPreview } from '../helpers/cost-preview'
import { refreshChoiceOptions } from '../helpers/refresh-choice-options'
import { PaymentSolver, describePaymentEffectPreview } from '../payment'
import { buildInternalPayChild } from '../helpers/pay-child'
import { resolveBuildPlayers } from '../helpers/build-players'
import { candidateBuildFarmPlayers, withTargetFarm } from '../helpers/target-farm'
import { playerBoard } from '../../domain'
import {
  collectLockedFarmTileKeys,
  collectSpecialStablePositions,
  applySpecialStableAt,
} from '../../cards/card-effects'
import { collectFarmChoiceCostAdjustments } from '../../cards/card-listeners'
import { addCardResourceGained, recordActionCostAttribution } from '../../cards/helpers/card-state'
import { findMatureFutureStableEntry, getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { getPastureSize } from '../../domain/pasture'
import { areFarmTilesAllowed } from '../../domain/farmyard-interaction'

const isSpecialStableEntry = (actionContext?: Record<string, unknown>): boolean =>
  actionContext?.specialStable === true

const readSpecialStablePayload = (
  actionContext: Record<string, unknown> | undefined,
  source: { specialStable?: FarmTilePosition } | undefined,
): FarmTilePosition | undefined => {
  if (!isSpecialStableEntry(actionContext)) return undefined
  const specialStable = source?.specialStable
  if (!specialStable) return undefined
  if (typeof specialStable.row !== 'number' || typeof specialStable.col !== 'number') return undefined
  return { row: specialStable.row, col: specialStable.col }
}

const readPendingStables = (actionContext: Record<string, unknown> | undefined) => {
  const farmPayload = actionContext?.farmPayload as
    | { stables?: FarmTilePosition[]; specialStable?: FarmTilePosition }
    | undefined
  const stables = farmPayload?.stables
  const specialStable = readSpecialStablePayload(actionContext, farmPayload)
  if (!Array.isArray(stables) || (stables.length === 0 && !specialStable)) return undefined
  return { stables, specialStable }
}

const readCostOverride = (
  actionContext?: Record<string, unknown>,
): Partial<Resource> | undefined => {
  const override = actionContext?.costOverride
  if (!override || typeof override !== 'object') return undefined
  return override as Partial<Resource>
}

const readStableCostDelta = (
  actionContext: Record<string, unknown> | undefined,
): Partial<Resource> | undefined => {
  return PaymentSolver.readExactCost(actionContext) ? undefined : readCostOverride(actionContext)
}

const readStableActionContext = (
  context: ActionAvailabilityContext,
): Record<string, unknown> | undefined => {
  const actionContext = context.actionContext
  if (actionContext) return actionContext
  const paramsActionContext = context.params?.actionContext
  if (!paramsActionContext || typeof paramsActionContext !== 'object') return undefined
  return paramsActionContext as Record<string, unknown>
}

const readFutureStableId = (actionContext?: Record<string, unknown>): string | undefined =>
  typeof actionContext?.futureMeepleId === 'string' ? actionContext.futureMeepleId : undefined

const readStableMax = (
  actionContext?: Record<string, unknown>,
): number | undefined => {
  const max = actionContext?.max
  if (typeof max !== 'number') return undefined
  return Math.max(0, Math.floor(max))
}

const isWithinStableMax = (
  actionContext: Record<string, unknown> | undefined,
  count: number,
) => {
  const max = readStableMax(actionContext)
  return max === undefined || count <= max
}

const isWithinStableZoneFilter = (
  player: PlayerState,
  stables: FarmTilePosition[],
  actionContext?: Record<string, unknown>,
): boolean => {
  if (actionContext?.zoneFilter !== 'pasture-1') return true
  const oneSizePastureCells = new Set<string>()
  for (const pasture of player.pastures ?? []) {
    if (getPastureSize(pasture) !== 1) continue
    for (const tile of pasture.tiles ?? []) {
      oneSizePastureCells.add(positionKey(tile))
    }
  }
  return stables.every((stable) => oneSizePastureCells.has(positionKey(stable)))
}

type StablePlacementContext = Pick<ActionExecutionContext, 'state' | 'player' | 'actionContext'>

const validateStablePlacement = (
  ctx: StablePlacementContext,
  stables: FarmTilePosition[],
): ActionExecutionResult | undefined => {
  const roles = resolveBuildPlayers(ctx)
  if (!roles) return { type: 'fail', errorKey: 'log.buildStableFail' }
  const lockedKeys = collectLockedFarmTileKeys(roles.farmOwner)
  const idx = ctx.state.players.indexOf(roles.farmOwner)
  const validated = playerBoard(ctx.state, idx).farmyard.canBuildStable(stables, lockedKeys)
  if (!validated.ok) return { type: 'fail', errorKey: validated.code ?? 'log.buildStableFail' }
  if (!isWithinStableZoneFilter(roles.farmOwner, stables, ctx.actionContext) || !areFarmTilesAllowed(stables, ctx.actionContext)) {
    return { type: 'fail', errorKey: 'log.buildStableFail' }
  }
  return undefined
}

const resolveStableTotalCost = (
  actionContext: Record<string, unknown> | undefined,
  count: number,
  partner = false,
) => {
  if (!isWithinStableMax(actionContext, count)) return null
  return PaymentSolver.resolveUnitCostWithDelta(
    { wood: partner && !readCostOverride(actionContext) ? 3 : stableWoodCost },
    PaymentSolver.readExactCost(actionContext),
    readStableCostDelta(actionContext),
    count,
  )
}

type StableCostResolution = {
  baseCost: Partial<Resource>
  finalCost: Partial<Resource>
  paymentCost: ComplexCost
  farmCostAttribution: ActionCostAttribution[]
}

const resolveStableTotalCostWithDiscount = (
  context: ActionAvailabilityContext,
  totalUnits: number,
): StableCostResolution | null => {
  const { state, player } = context
  const actionContext = readStableActionContext(context)
  const roles = resolveBuildPlayers({ state, player, actionContext })
  const partner = roles !== undefined && roles.builder.id !== roles.farmOwner.id
  const baseCost = resolveStableTotalCost(actionContext, totalUnits, partner)
  const unitCost = resolveStableTotalCost(actionContext, 1, partner)
  if (!baseCost || !unitCost) return null
  const adjustments = collectFarmChoiceCostAdjustments(requireActionHookRegistry(context.actionHooks), state, player, 'stables', {
    ...context.params,
    stableCount: totalUnits,
    stableUnitCost: unitCost,
  }, context.space, { sourceCard: context.sourceCard, actionContext })
  const finalCost: Partial<Resource> = { ...baseCost }
  for (const [key, delta] of Object.entries(adjustments.costs)) {
    if (typeof delta !== 'number' || delta === 0) continue
    const k = key as keyof Resource
    finalCost[k] = Math.max(0, (finalCost[k] ?? 0) + delta)
    if (finalCost[k] === 0) delete finalCost[k]
  }
  const paymentCost: ComplexCost = { unitFee: unitCost, nb: totalUnits }
  if (Object.keys(adjustments.costs).length > 0) paymentCost.fee = adjustments.costs
  if (adjustments.trades.length > 0) paymentCost.trades = adjustments.trades
  if (adjustments.bonuses.length > 0) paymentCost.bonuses = adjustments.bonuses
  if (adjustments.paymentResourceProviders.length > 0) {
    paymentCost.paymentResourceProviders = adjustments.paymentResourceProviders
  }
  return {
    baseCost,
    finalCost,
    paymentCost,
    farmCostAttribution: adjustments.costAttribution,
  }
}

const buildStableFarmSelection = (
  context: ActionAvailabilityContext,
) => {
  const { state, player } = context
  const actionContext = readStableActionContext(context)
  const roles = resolveBuildPlayers({ state, player, actionContext })
  if (!roles) return undefined
  const { farmOwner } = roles
  const zoneFilter = actionContext?.zoneFilter
  const max = actionContext?.max
  const reserve = getAvailableStableSupplyCount(state, farmOwner, readFutureStableId(actionContext))
  const selectionMax = typeof max === 'number' ? Math.min(max, reserve) : reserve
  const idx = state.players.indexOf(farmOwner)
  let affordableMax = 0
  for (let count = 1; count <= selectionMax; count += 1) {
    const resolution = resolveStableTotalCostWithDiscount(context, count)
    if (!resolution) break
    if (!PaymentSolver.canAffordTypedFlatCost(player, resolution.paymentCost, 'stables', state)) break
    affordableMax = count
  }
  const farm = playerBoard(state, idx).farmInteraction.selectableTiles('stable', {
    costOverride: readStableCostDelta(actionContext),
    exactCost: PaymentSolver.readExactCost(actionContext),
    zoneFilter: zoneFilter === 'pasture-1' ? 'pasture-1' : undefined,
    max: selectionMax,
    actionContext,
  })
  if (farm.farmType !== 'stable') return farm
  farm.maxSelections = Math.min(farm.selectableTiles.length, affordableMax)
  const specialStablePositions = affordableMax > 0 && isSpecialStableEntry(actionContext)
    ? collectSpecialStablePositions(state, player, farmOwner).map((c) => c.position)
    : []
  return specialStablePositions.length > 0 ? { ...farm, specialStablePositions } : farm
}

const isStableStructurallyPossible = (context: ActionAvailabilityContext): boolean => {
  const actionContext = readStableActionContext(context)
  if (actionContext?.targetFarmPlayerId === undefined && context.state.team?.configuration.cooperationRules) {
    return candidateBuildFarmPlayers({ ...context, actionContext }).some(farmOwner => isStableStructurallyPossible({
      ...context, actionContext: withTargetFarm(actionContext, farmOwner.id),
    }))
  }
  const roles = resolveBuildPlayers({ ...context, actionContext: readStableActionContext(context) })
  return roles !== undefined && getAvailableStableSupplyCount(context.state, roles.farmOwner,
    readFutureStableId(readStableActionContext(context))) > 0
}

const canExecuteStableCostPreview = (
  context: ActionAvailabilityContext,
): boolean => {
  const actionContext = readStableActionContext(context)
  if (actionContext?.targetFarmPlayerId === undefined && context.state.team?.configuration.cooperationRules) {
    return candidateBuildFarmPlayers({ ...context, actionContext }).some(farmOwner => canExecuteStableCostPreview({
      ...context, actionContext: withTargetFarm(actionContext, farmOwner.id),
    }))
  }
  if (!isStableStructurallyPossible(context)) return false
  const farm = buildStableFarmSelection(context)
  if (!farm || farm.farmType !== 'stable') return false
  if (farm.maxSelections > 0) return true
  return (farm.specialStablePositions?.length ?? 0) > 0
}

const stablesCostPreview: ActionCostPreview = {
  unitCost: 'stable',
  isStructurallyPossible: isStableStructurallyPossible,
  getBaseCost: (context) => {
    const actionContext = readStableActionContext(context)
    const roles = resolveBuildPlayers({ ...context, actionContext })
    return resolveStableTotalCost(actionContext, 1, roles !== undefined && roles.builder.id !== roles.farmOwner.id) ?? {}
  },
  canExecute: canExecuteStableCostPreview,
}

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


const finalizeStables = (
  ctx: ActionMutationContext,
  stables: FarmTilePosition[],
  paymentChoice: string | undefined,
  specialStable: FarmTilePosition | undefined,
): ActionExecutionResult => {
  const roles = resolveBuildPlayers(ctx)
  if (!roles) return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  const { builder, farmOwner } = roles
  const totalUnits = stables.length + (specialStable ? 1 : 0)
  if (totalUnits > getAvailableStableSupplyCount(ctx.state, farmOwner, readFutureStableId(ctx.actionContext))) {
    return { type: 'fail', errorKey: 'log.buildStableFail' }
  }
  const placementError = stables.length > 0 ? validateStablePlacement(ctx, stables) : undefined
  if (placementError?.type === 'fail') return { ...placementError, recoverable: true }
  const costResolution = resolveStableTotalCostWithDiscount(
    ctx,
    totalUnits,
  )
  if (!costResolution) return { type: 'fail', errorKey: 'log.buildStableFail' }
  const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
    builder,
    costResolution.paymentCost,
    'pay:stable',
    paymentChoice,
    { type: 'fail', errorKey: 'log.buildStableFail' },
    'stables',
    ctx.state,
  )
  if (payment.type !== 'selected') {
    return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: payment.type === 'fail' && payment.recoverable === true }
  }
  const nextPlayer = JSON.parse(JSON.stringify(farmOwner)) as PlayerState
  let specialSourceCardId: string | undefined
  if (specialStable) {
    const applied = applySpecialStableAt(ctx.state, builder, nextPlayer, specialStable)
    if (!applied) return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
    specialSourceCardId = applied.sourceCardId
  }
  const farmOperation = commitFarmOperation(farmOwner, { kind: 'stables', positions: stables, standingSpecialStableCount: getStandingSpecialStableCount(farmOwner), specialStables: specialStable && specialSourceCardId ? [{ ...specialStable, sourceCardId: specialSourceCardId }] : [], preparedPlayer: nextPlayer, sourceCardId: ctx.sourceCard }, ctx.eventSink, builder)
  const futureStable = findMatureFutureStableEntry(ctx.state, farmOwner, readFutureStableId(ctx.actionContext))
  if (futureStable) futureStable.resources.stable = Math.max(0, (futureStable.resources.stable ?? 0) - totalUnits)
  recordActionCostAttribution(
    builder,
    costResolution.farmCostAttribution,
    costResolution.baseCost,
    costResolution.finalCost,
  )
  if (ctx.sourceCard) {
    addCardResourceGained(builder, ctx.sourceCard, { stable: stables.length })
  }
  const resourcesPaid = sanitizePayableCost(payment.solution.resourcesPaid)
  const stableItems: FarmStableBuiltEvent['stables'] = stables.map((stable) => ({
    playerId: farmOwner.id,
    row: stable.row,
    col: stable.col,
    kind: 'normal',
  }))
  if (specialStable && specialSourceCardId) {
    stableItems.push({
      playerId: farmOwner.id,
      row: specialStable.row,
      col: specialStable.col,
      kind: 'special',
      sourceCardId: specialSourceCardId,
    })
  }
  const seasonalGrant = readSeasonalGrant(ctx.actionContext?.seasonalGrant)
  ctx.eventSink?.emit<'farm.stableBuilt'>({
    type: 'farm.stableBuilt',
    actorPlayerId: builder.id,
    targetPlayerId: farmOwner.id,
    newlyUsedTiles: farmOperation.newlyUsedTiles,
    sourceActionId: ctx.space.id,
    stables: stableItems,
    ...(seasonalGrant ? { seasonalGrant } : {}),
  })
  return {
    type: 'ok',
    farmOperations: [farmOperation],
    resourcesPaid,
    extraData: { builtStables: stables },
    internalChildren: {
      beforeHostListeners: [
        buildInternalPayChild({
          cost: costResolution.paymentCost,
          costType: 'stables',
          optionPrefix: 'pay:stable',
          paymentChoice,
          sourceCard: ctx.sourceCard,
          sourceActionId: ctx.space.id,
        }),
      ],
    },
  }
}

const validateStableSelection = (
  ctx: StablePlacementContext,
  stables: FarmTilePosition[],
  specialStable: FarmTilePosition | undefined,
): ActionExecutionResult | undefined => {
  const roles = resolveBuildPlayers(ctx)
  if (!roles) return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  const totalUnits = stables.length + (specialStable ? 1 : 0)
  if (totalUnits > getAvailableStableSupplyCount(ctx.state, roles.farmOwner, readFutureStableId(ctx.actionContext))) {
    return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  }
  const placementError = stables.length > 0 ? validateStablePlacement(ctx, stables) : undefined
  if (placementError?.type === 'fail') return { ...placementError, recoverable: true }
  if (specialStable && !collectSpecialStablePositions(ctx.state, roles.builder, roles.farmOwner).some(({ position }) =>
    position.row === specialStable.row && position.col === specialStable.col,
  )) {
    return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  }
  return undefined
}

const resolveStableSelection = (
  ctx: ActionMutationContext,
  stables: FarmTilePosition[],
  specialStable: FarmTilePosition | undefined,
): ActionExecutionResult => {
  const totalUnits = stables.length + (specialStable ? 1 : 0)
  if (totalUnits === 0) {
    return { type: 'fail', errorKey: 'NO_SELECTION', recoverable: true }
  }
  const selectionError = validateStableSelection(ctx, stables, specialStable)
  if (selectionError) return selectionError
  const costResolution = resolveStableTotalCostWithDiscount(
    ctx,
    totalUnits,
  )
  if (!costResolution) return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
    ctx.player,
    costResolution.paymentCost,
    'pay:stable',
    undefined,
    { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true },
    'stables',
    ctx.state,
  )
  if (payment.type === 'request') {
    return {
      type: 'request',
      request: payment.request,
      promptKey: payment.promptKey,
      extraData: {
        actionContextWrite: { farmPayload: { stables, specialStable } },
      },
    }
  }
  if (payment.type === 'fail') {
    return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  }
  return finalizeStables(ctx, stables, undefined, specialStable)
}

export const stablesAction: ActionDefinition = {
  id: 'stables',
  farmBuild: { kinds: ['stables'] },
  nameKey: 'actions.stables.name',
  descriptionKey: 'actions.stables.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, opts) =>
    canExecuteWithCostPreview(
      stablesCostPreview,
      { ...opts, actionHooks: opts?.actionHooks, state, player },
  ),
  costPreview: stablesCostPreview,
  projectInteractionRequest: (context, request) => {
    if (!context.afterAnytime) return { request }
    if (request.kind === 'farm-select') {
      const farm = buildStableFarmSelection(context)
      return { request: farm ? { ...request, farm } : request }
    }
    const selection = readPendingStables(context.actionContext)
    if (request.kind !== 'choice' || !selection) return { request }
    const price = validateStableSelection(context, selection.stables, selection.specialStable) ? null
      : resolveStableTotalCostWithDiscount(context, selection.stables.length + (selection.specialStable ? 1 : 0))
    if (!price) return { request: { ...request, options: refreshChoiceOptions(request.options, []) } }
    return {
      request: PaymentSolver.refreshCostPaymentChoice(request, context.player, price.paymentCost, 'pay:stable', {
        costType: 'stables', state: context.state,
      }),
    }
  },
  previewEffect: (context) => {
    const { state, player, actionContext, previewMode } = context
    if (previewMode === 'base') return { kind: 'unitCost', unit: 'stable' as const, actionNameKey: 'actions.stables.name', resourcesPaid: stablesCostPreview.getBaseCost({ actionHooks: context.actionHooks, state, player, params: { actionContext } }) }

    const selection = buildStableFarmSelection(context)
    if (!selection || selection.farmType !== 'stable') return undefined
    return { kind: 'actionCosts', actionNameKey: 'actions.stables.name',
      options: Array.from({ length: selection.maxSelections }, (_, index) => {
        const resolution = resolveStableTotalCostWithDiscount(context, index + 1)
        const solutions = resolution ? PaymentSolver.computeOptions(state, state.players.indexOf(player), resolution.paymentCost, { actionId: 'stables', costType: 'stables' }) : []
        return { amount: index + 1, paymentOptions: solutions.map(solution => describePaymentEffectPreview(solution, false, { paymentResourceProviders: resolution?.paymentCost.paymentResourceProviders })) }
      }),
    }
  },
  execute: (context): ActionExecutionResult => {
    const farm = buildStableFarmSelection(context)
    if (!farm) return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
    const onlyTile = farm.farmType === 'stable' && farm.maxSelections === 1 && farm.selectableTiles.length === 1
      && !('specialStablePositions' in farm) ? farm.selectableTiles[0] : undefined
    if (readStableActionContext(context)?.autoResolveSingleSelection === true && onlyTile) {
      return resolveStableSelection(context, [onlyTile], undefined)
    }
    return {
      type: 'request',
      request: {
        kind: 'farm-select',
        ...(resolveBuildPlayers(context)?.farmOwner.id !== context.player.id ? { farmOwnerPlayerId: resolveBuildPlayers(context)?.farmOwner.id } : {}),
        farm,
        options: [
          { value: 'confirm', labelKey: 'ui.interactionStableConfirm' },
        ],
      },
      promptKey: 'ui.interactionStableSelect',
    }
  },
  resolveChoice: (ctx, choice, payload): ActionExecutionResult => {
    const roles = resolveBuildPlayers(ctx)
    if (!roles) return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
    if (choice === 'cancel') {
      return {
        type: 'fail',
        errorKey: 'log.buildStableFail',
        recoverable: true,
      }
    }

    if (choice.startsWith('pay:stable:')) {
      const selection = readPendingStables(ctx.actionContext)
      if (!selection) return { type: 'fail', errorKey: 'log.buildStableFail' }
      return finalizeStables(ctx, selection.stables, choice, selection.specialStable)
    }

    if (payload && choice === 'confirm') {
      const stables = (payload as { stables?: FarmTilePosition[] }).stables ?? []
      const specialStable = readSpecialStablePayload(
        ctx.actionContext,
        payload as { specialStable?: FarmTilePosition },
      )
      return resolveStableSelection(ctx, stables, specialStable)
    }

    return { type: 'fail', errorKey: 'log.buildStableFail', recoverable: true }
  },
}
