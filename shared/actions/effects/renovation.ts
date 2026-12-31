import type {
  ActionChoiceOption,
  ActionCostPreview,
  ActionDefinition,
  ActionExecutionContext,
  ActionExecutionResult,
  InternalActionChild,
  Bonus,
  CardProvidedPaymentResourceProvider,
  ComplexCost,
  PlayerState,
  Resource,
  Trade,
} from '../../contract/types'
import { canExecuteWithCostPreview } from '../helpers/cost-preview'
import { PaymentSolver, describePaymentEffectPreview } from '../payment'
import { mergeResources } from '../../utils/resources'
import { buildInternalPayChild } from '../helpers/pay-child'
import { playerHasCardCapability } from '../../cards/helpers/card-type'

type RenovationTarget = Exclude<PlayerState['houseType'], 'wood'>

type RenovationPlan = {
  nextType: RenovationTarget
  cost: ComplexCost
}

type PendingRenovation = {
  from: PlayerState['houseType']
  to: RenovationTarget
  rooms: { row: number; col: number }[]
}

type RenovationCostAdjustments = {
  trades?: Trade[]
  bonuses?: Bonus[]
  paymentResourceProviders?: CardProvidedPaymentResourceProvider[]
}

const readRenovationCostAdjustments = (
  context: Pick<ActionExecutionContext, 'costTrades' | 'costBonuses' | 'paymentResourceProviders' | 'actionContext'>,
): RenovationCostAdjustments | undefined => {
  const trades = context.costTrades ?? []
  const bonuses = [...(context.actionContext?.costBonuses ?? []), ...(context.costBonuses ?? [])]
  const paymentResourceProviders = context.paymentResourceProviders ?? []
  if (trades.length === 0 && bonuses.length === 0 && paymentResourceProviders.length === 0) {
    return undefined
  }
  return { trades, bonuses, paymentResourceProviders }
}

const readPendingRenovation = (
  result: Extract<ActionExecutionResult, { type: 'ok' }>,
): PendingRenovation | null => {
  const raw = result.extraData?.renovation
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<PendingRenovation>
  if (r.from !== 'wood' && r.from !== 'clay') return null
  if (r.to !== 'clay' && r.to !== 'stone') return null
  if (!Array.isArray(r.rooms)) return null
  return {
    from: r.from,
    to: r.to,
    rooms: r.rooms,
  }
}

const mergeRenovationCost = (
  baseCost: ComplexCost,
  costOverride?: Partial<Resource>,
): ComplexCost => {
  if (!costOverride) return baseCost
  return {
    ...baseCost,
    fees: [mergeResources(baseCost.fees?.[0] ?? {}, costOverride)],
  }
}

const appendRenovationAdjustments = (
  cost: ComplexCost,
  costAdjustments?: RenovationCostAdjustments,
): ComplexCost => {
  const trades = costAdjustments?.trades ?? []
  const bonuses = costAdjustments?.bonuses ?? []
  const paymentResourceProviders = costAdjustments?.paymentResourceProviders ?? []
  if (trades.length === 0 && bonuses.length === 0 && paymentResourceProviders.length === 0) {
    return cost
  }
  return {
    ...cost,
    ...(trades.length > 0 ? { trades: [...(cost.trades ?? []), ...trades] } : {}),
    ...(bonuses.length > 0 ? { bonuses: [...(cost.bonuses ?? []), ...bonuses] } : {}),
    ...(paymentResourceProviders.length > 0
      ? {
          paymentResourceProviders: [
            ...(cost.paymentResourceProviders ?? []),
            ...paymentResourceProviders,
          ],
        }
      : {}),
  }
}

const resolveRenovationActionCost = (
  baseCost: ComplexCost,
  actionContext?: Record<string, unknown>,
  costOverride?: Partial<Resource>,
  costAdjustments?: RenovationCostAdjustments,
): ComplexCost | null => {
  const exactCost = PaymentSolver.readExactCost(actionContext)
  if (exactCost) {
    const resolved = PaymentSolver.resolveUnitCostWithDelta({}, exactCost, costOverride, 1)
    return resolved ? appendRenovationAdjustments({ fee: resolved }, costAdjustments) : null
  }
  return appendRenovationAdjustments(mergeRenovationCost(baseCost, costOverride), costAdjustments)
}

export const buildRenovationPlan = (
  player: PlayerState,
  target: RenovationTarget,
): RenovationPlan | null => {
  if (playerHasCardCapability(player, 'blocksRenovation')) return null
  const isLegal =
    (player.houseType === 'wood' && (target === 'clay' || target === 'stone'))
    || (player.houseType === 'clay' && target === 'stone')
  if (!isLegal) return null

  const material: 'clay' | 'stone' = target
  return {
    nextType: target,
    cost: {
      fees: [{ reed: 1 }],
      unitFee: { [material]: 1 },
      nb: player.rooms,
    },
  }
}

export const getRenovation = (player: PlayerState): RenovationPlan | null => {
  if (player.houseType === 'wood') return buildRenovationPlan(player, 'clay')
  if (player.houseType === 'clay') return buildRenovationPlan(player, 'stone')
  return null
}

const readSelectedTarget = (
  params?: Record<string, unknown>,
): RenovationTarget | null => {
  const value = params?.selectedOption
  if (value === 'clay' || value === 'stone') return value
  return null
}

const planForContext = (
  player: PlayerState,
  params?: Record<string, unknown>,
): RenovationPlan | null => {
  const explicit = readSelectedTarget(params)
  if (explicit) return buildRenovationPlan(player, explicit)
  return getRenovation(player)
}

export const canRenovate = (
  player: PlayerState,
  costOverride?: Partial<Resource>,
  renovationOverride?: RenovationPlan | null,
) => {
  const renovation = renovationOverride ?? getRenovation(player)
  if (!renovation) return false
  const cost = mergeRenovationCost(renovation.cost, costOverride)
  return PaymentSolver.canAffordTypedFlatCost(player, cost, 'renovation')
}

export const renovateHouse = (
  player: PlayerState,
  costOverride?: Partial<Resource>,
  renovationOverride?: RenovationPlan | null,
) => {
  const renovation = renovationOverride ?? getRenovation(player)
  if (!renovation) return false
  const cost = mergeRenovationCost(renovation.cost, costOverride)
  if (!PaymentSolver.payTypedFlatCost(player, cost, 'renovation')) return false
  player.houseType = renovation.nextType
  return true
}

const flattenRenovationCost = (cost: ComplexCost): Partial<Resource> => {
  const unit = cost.unitFee ?? {}
  const nb = cost.nb ?? 0
  const acc: Partial<Resource> = {}
  for (const [k, v] of Object.entries(unit)) {
    acc[k as keyof Resource] = (v ?? 0) * nb
  }
  return mergeResources(acc, cost.fees?.[0] ?? {})
}

const renovateHouseCostPreview: ActionCostPreview = {
  dependsOnHouseType: true,
  isStructurallyPossible: ({ player }) =>
    !playerHasCardCapability(player, 'blocksRenovation') &&
    (player.houseType === 'wood' || player.houseType === 'clay'),
  canExecute: (context, costOverride) => {
    const { player, params } = context
    const plan = planForContext(player, params)
    if (!plan) return false
    const { actionContext } = context
    const cost = resolveRenovationActionCost(
      plan.cost,
      actionContext,
      costOverride,
      readRenovationCostAdjustments(context),
    )
    return cost ? PaymentSolver.canAffordTypedFlatCost(player, cost, 'renovation') : false
  },
  getBaseCost: (context) => {
    const { player, params } = context
    const plan = planForContext(player, params)
    if (!plan) return {}
    const { actionContext } = context
    const exactCost = PaymentSolver.readExactCost(actionContext)
    if (exactCost) return PaymentSolver.resolveUnitCostWithDelta({}, exactCost, undefined, 1) ?? {}
    return flattenRenovationCost(plan.cost)
  },
}

const RENOVATION_TARGET_LABELS: Record<RenovationTarget, string> = {
  clay: 'ui.interactionRenovateToClay',
  stone: 'ui.interactionRenovateToStone',
}

const baseRenovationOptions = (
  player: PlayerState,
  params?: Record<string, unknown>,
): ActionChoiceOption[] => {
  const plan = planForContext(player, params)
  return plan ? [{ value: plan.nextType, labelKey: RENOVATION_TARGET_LABELS[plan.nextType] }] : []
}

const buildRenovationPayChild = (cost: ComplexCost): InternalActionChild => {
  return buildInternalPayChild({
    cost,
    costType: 'renovation',
    optionPrefix: 'renovation',
  })
}

export const renovateHouseAction: ActionDefinition = {
  id: 'renovate-house',
  nameKey: 'actions.renovate-house.name',
  descriptionKey: 'actions.renovate-house.description',
  previewEffect: context => {
    const { state, player, params, previewMode, actionContext, costs } = context
    const plan = planForContext(player, params)
    if (!plan) return undefined
    if (previewMode === 'base') return { kind: 'unitCost', resourcesPaid: plan.cost.unitFee ?? {}, fixedFee: plan.cost.fees?.[0] ?? plan.cost.fee ?? {}, unit: 'room', actionNameKey: 'actions.renovate-house.name' }
    const cost = resolveRenovationActionCost(plan.cost, actionContext, costs, readRenovationCostAdjustments(context))
    if (!cost) return undefined
    const solutions = PaymentSolver.computeOptions(state, state.players.indexOf(player), cost, { actionId: 'renovate-house', costType: 'renovation' })
    return { kind: 'rule', description: { kind: 'group', operator: 'xor', separator: ' / ', parts: solutions.map(solution => ({ kind: 'action', labelKey: RENOVATION_TARGET_LABELS[plan.nextType], effectPreview: describePaymentEffectPreview(solution, false, { paymentResourceProviders: cost.paymentResourceProviders }) })) } }
  },
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, opts) =>
    canExecuteWithCostPreview(
      renovateHouseCostPreview,
      { actionHooks: opts?.actionHooks, state, player, actionContext: opts?.actionContext },
    ),
  costPreview: renovateHouseCostPreview,
  chooseBeforeTriggers: true,
  getBaseChoiceOptions: ({ player, params }) => baseRenovationOptions(player, params),
  choicePromptKey: 'ui.interactionChooseRenovationTarget',
  noChoiceLogKey: 'log.renovationFail',
  emitLeafActionDetail: true,
  execute: () => ({ type: 'fail', errorKey: 'log.renovationFail' }),
  resolveChoice: (ctx, choice) => {
    const { player, params, costs, actionContext } = ctx
    const failure: ActionExecutionResult = { type: 'fail', errorKey: 'log.renovationFail' }
    const target: RenovationTarget | null =
      (choice === 'clay' || choice === 'stone' ? choice : null)
      ?? readSelectedTarget(params)
    if (!target) return failure
    const plan = buildRenovationPlan(player, target)
    if (!plan) return failure
    const totalCost = resolveRenovationActionCost(
      plan.cost,
      actionContext,
      costs,
      readRenovationCostAdjustments(ctx),
    )
    if (!totalCost) return failure
    const from = player.houseType
    return {
      type: 'ok',
      extraData: {
        renovation: {
          from,
          to: plan.nextType,
          rooms: player.roomTiles.map(({ row, col }) => ({ row, col })),
        },
      },
      internalChildren: {
        beforeHostListeners: [buildRenovationPayChild(totalCost)],
      },
    }
  },
  committedChoice: (_context, result) => readPendingRenovation(result)?.to,
  completeInternalChildren: ({ player, eventSink }, result) => {
    const renovation = readPendingRenovation(result)
    if (!renovation) return { type: 'ok' }
    player.houseType = renovation.to
    eventSink.emit<'farm.renovated'>({
      type: 'farm.renovated',
      playerId: player.id,
      from: renovation.from,
      to: renovation.to,
      rooms: renovation.rooms,
    })
    return result
  },
}
