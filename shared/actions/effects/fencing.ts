import { parseFenceSelectionPayload } from '../../contract/protocol/farm-selection'
import type { FenceSelectionPayload, FenceSelectionQuote } from '../../contract/protocol/game'
import { commitFarmOperation } from '../../domain/farm-operations'
import { getPastureTileKeys, getNewlyEnclosedPastureTiles } from '../../domain/farmyard-usage'
import { getPastureBorderKeys } from '../../domain/farmyard-space-states'
import { createPastureLayouts, previousPastureEdges, shortFenceLayouts, type PastureLayout, type PastureLayoutFilter } from '../../domain/pasture-layouts'
import type {
  ActionCostAttribution,
  ActionDefinition,
  ActionExecutionContext,
  ActionExecutionResult,
  ActionMutationContext,
  ActionSpace,
  Bonus,
  ComplexCost,
  FarmTilePosition,
  FenceSegment,
  FenceSegmentType,
  GameState,
  PaymentResourceMap,
  PlayerState,
  Resource,
  Trade,
} from '../../contract/types'
import { PaymentSolver } from '../payment'
import { buildInternalPayChild } from '../helpers/pay-child'
import { refreshChoiceOptions } from '../helpers/refresh-choice-options'
import { playerBoard, normalizePlayerFarm } from '../../domain'
import {
  getFarmyardEdgeIds,
  isFarmyardBorderEdge,
  isFarmyardEdge,
  positionKey,
} from '../../domain/farm'
import type {
  FenceCostPolicy,
  FencePastureBounds,
  FenceSegmentBounds,
  FenceSourcePolicy,
  FenceValidationOptions,
  FenceValidationResult,
} from '../../domain/farmyard'
import {
  defaultFenceWoodCosts,
  computeFenceWoodCost,
  borrowedFenceDonorCapTotal,
  isBorrowedFenceSourcePolicy,
} from '../../domain/farmyard'
import {
  MAX_ORDINARY_FENCE_PIECES,
  getOwnOrdinaryFenceCount,
} from '../../domain/fence-segments'
import {
  getOwnOrdinaryFenceBuildLimit,
  getOwnOrdinaryFenceReserveCount,
  addConsumedSupplyTokenCount,
} from '../../domain/supply-tokens'
import { findPlayerById } from '../../domain/player'
import { collectLockedFarmTileKeys } from '../../cards/card-effects'
import { requireActionHookRegistry, type ActionHookRegistry } from '../hooks'
import { getMatchingListeners, collectFarmChoiceCostAdjustments } from '../../cards/card-listeners'
import { playerCanBuildPalisades } from '../../cards/helpers/card-type'
import { recordActionCostAttribution, resolveActionCostAttribution } from '../../cards/helpers/card-state'
import {
  selectedFenceSupplyCount,
  fenceCostDiscountCount,
  fallbackFenceSupplyCount,
  fallbackFenceUseCount,
  settleFenceContributions,
} from '../helpers/fence-contributions'
import { isThroughTheSeasonsSeason } from '../../seasons/rules'

export const maxFences = MAX_ORDINARY_FENCE_PIECES
export const stableWoodCost = 2
export const minimumFenceSegments = 4

export type FenceActionPolicy = {
  allowedSegmentTypes?: FenceSegmentType[]
  sourcePolicy?: FenceSourcePolicy
  segmentBounds?: FenceSegmentBounds
  newPastureBounds?: FencePastureBounds
  newRegionBounds?: FencePastureBounds
  costPolicy?: FenceCostPolicy
  paymentBudget?: PaymentResourceMap
  pastureBounds?: FenceValidationOptions['pastureBounds']
  cancelPolicy?: 'allowCancel' | 'forbidCancel'
  preserveAnimalTotals?: boolean
  connectionPolicy?: FenceValidationOptions['connectionPolicy']
  allowedNewRegionTiles?: FarmTilePosition[]
  allowTerrainInNewRegions?: boolean
  suppressTerrainRegions?: boolean
  promptHintKey?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFenceSegmentType = (value: unknown): value is FenceSegmentType =>
  value === 'fence' || value === 'palisade'

const isFarmTilePosition = (value: unknown): value is FarmTilePosition => {
  if (!isRecord(value)) return false
  return typeof value.row === 'number' && typeof value.col === 'number'
}

const readBorrowedDonorCaps = (value: unknown): Record<string, number> | undefined => {
  if (!isRecord(value)) return undefined
  const result: Record<string, number> = {}
  for (const [donorId, cap] of Object.entries(value)) {
    if (typeof cap !== 'number' || !Number.isInteger(cap) || cap < 0) continue
    result[donorId] = cap
  }
  return result
}

const readFenceSourcePolicy = (value: unknown): FenceSourcePolicy | undefined => {
  if (value === 'ownOnly') return 'ownOnly'
  if (!isRecord(value) || value.kind !== 'borrowed') return undefined
  const donorCaps = readBorrowedDonorCaps(value.donorCaps)
  if (!donorCaps) return undefined
  return { kind: 'borrowed', donorCaps }
}

const readPaymentBudget = (value: unknown): PaymentResourceMap | undefined => {
  if (!isRecord(value)) return undefined
  const result: PaymentResourceMap = {}
  for (const [key, amount] of Object.entries(value)) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) continue
    result[key as keyof PaymentResourceMap] = amount
  }
  return Object.keys(result).length > 0 ? result : undefined
}

export function readFenceActionPolicy(
  actionContext: Record<string, unknown> | undefined,
): FenceActionPolicy {
  if (!actionContext) return {}
  if (!isRecord(actionContext.fencePolicy)) return {}
  const source = actionContext.fencePolicy
  const allowedSegmentTypes = Array.isArray(source.allowedSegmentTypes)
    ? source.allowedSegmentTypes.filter(isFenceSegmentType)
    : undefined
  return {
    allowedSegmentTypes:
      allowedSegmentTypes && allowedSegmentTypes.length > 0
        ? allowedSegmentTypes
        : undefined,
    sourcePolicy: readFenceSourcePolicy(source.sourcePolicy),
    segmentBounds: isRecord(source.segmentBounds)
      ? (source.segmentBounds as FenceSegmentBounds)
      : undefined,
    newPastureBounds: isRecord(source.newPastureBounds)
      ? (source.newPastureBounds as FencePastureBounds)
      : undefined,
    newRegionBounds: isRecord(source.newRegionBounds)
      ? (source.newRegionBounds as FencePastureBounds)
      : undefined,
    costPolicy: isRecord(source.costPolicy)
      ? (source.costPolicy as FenceCostPolicy)
      : undefined,
    paymentBudget: readPaymentBudget(source.paymentBudget),
    pastureBounds: isRecord(source.pastureBounds)
      ? (source.pastureBounds as FenceValidationOptions['pastureBounds'])
      : undefined,
    cancelPolicy:
      source.cancelPolicy === 'allowCancel' ||
      source.cancelPolicy === 'forbidCancel'
        ? source.cancelPolicy
        : undefined,
    preserveAnimalTotals:
      typeof source.preserveAnimalTotals === 'boolean'
        ? source.preserveAnimalTotals
        : undefined,
    connectionPolicy:
      source.connectionPolicy === 'allowDisconnected'
        ? 'allowDisconnected'
        : undefined,
    allowedNewRegionTiles: Array.isArray(source.allowedNewRegionTiles)
      ? source.allowedNewRegionTiles.filter(isFarmTilePosition)
      : undefined,
    allowTerrainInNewRegions:
      typeof source.allowTerrainInNewRegions === 'boolean'
        ? source.allowTerrainInNewRegions
        : undefined,
    suppressTerrainRegions:
      typeof source.suppressTerrainRegions === 'boolean'
        ? source.suppressTerrainRegions
        : undefined,
    promptHintKey:
      typeof source.promptHintKey === 'string'
        ? source.promptHintKey
        : undefined,
  }
}

const hasFenceActionPolicy = (policy: FenceActionPolicy): boolean =>
  policy.allowedSegmentTypes !== undefined ||
  policy.sourcePolicy !== undefined ||
  policy.segmentBounds !== undefined ||
  policy.newPastureBounds !== undefined ||
  policy.newRegionBounds !== undefined ||
  policy.costPolicy !== undefined ||
  policy.paymentBudget !== undefined ||
  policy.pastureBounds !== undefined ||
  policy.cancelPolicy !== undefined ||
  policy.preserveAnimalTotals !== undefined ||
  policy.connectionPolicy !== undefined ||
  policy.allowedNewRegionTiles !== undefined ||
  policy.allowTerrainInNewRegions !== undefined ||
  policy.suppressTerrainRegions !== undefined

const hasCanStartPolicy = (policy: FenceActionPolicy): boolean =>
  policy.sourcePolicy !== undefined ||
  policy.segmentBounds !== undefined ||
  policy.newPastureBounds !== undefined ||
  policy.newRegionBounds !== undefined ||
  policy.costPolicy !== undefined ||
  policy.paymentBudget !== undefined ||
  policy.pastureBounds !== undefined ||
  policy.connectionPolicy !== undefined ||
  policy.allowedNewRegionTiles !== undefined ||
  policy.allowTerrainInNewRegions !== undefined ||
  policy.suppressTerrainRegions !== undefined

const borrowedPolicyWithCurrentCaps = (
  state: GameState,
  activePlayer: PlayerState,
  policy: FenceActionPolicy,
): FenceActionPolicy => {
  if (!isBorrowedFenceSourcePolicy(policy.sourcePolicy)) return policy
  const donorCaps: Record<string, number> = {}
  for (const [donorId, cap] of Object.entries(policy.sourcePolicy.donorCaps)) {
    const donor = findPlayerById(state, donorId)
    donorCaps[donorId] = donor && donor.id !== activePlayer.id
      ? Math.min(cap, getOwnOrdinaryFenceReserveCount(donor))
      : 0
  }
  return { ...policy, sourcePolicy: { kind: 'borrowed', donorCaps } }
}

const sourceOrdinaryCapacity = (
  player: PlayerState,
  policy: FenceActionPolicy,
  selectedSupplyFences: number,
  fallbackSupplyFences: number,
): number => {
  if (isBorrowedFenceSourcePolicy(policy.sourcePolicy)) {
    return borrowedFenceDonorCapTotal(policy.sourcePolicy)
  }
  const remainingBuildCapacity = Math.max(
    0,
    getOwnOrdinaryFenceBuildLimit(player) - getOwnOrdinaryFenceCount(player),
  )
  const availableOrdinaryFenceTokens =
    getOwnOrdinaryFenceReserveCount(player) + selectedSupplyFences + fallbackSupplyFences
  return Math.min(remainingBuildCapacity, availableOrdinaryFenceTokens)
}

const fallbackOrdinaryReserve = (player: PlayerState, policy: FenceActionPolicy): number | undefined =>
  isBorrowedFenceSourcePolicy(policy.sourcePolicy) ? undefined : getOwnOrdinaryFenceReserveCount(player)

const boardForPlayer = (state: GameState, player: PlayerState) => {
  const idx = (state.players ?? []).indexOf(player)
  if (idx >= 0) return playerBoard(state, idx)
  return playerBoard({ ...state, players: [player] }, 0)
}

const fenceValidationOptions = (
  player: PlayerState,
  allowPalisades: boolean,
  policy: FenceActionPolicy,
  fenceSources?: Record<string, string>,
  actionContext?: Record<string, unknown>,
  contributor: PlayerState = player,
): FenceValidationOptions => {
  const selectedSupplyFences = selectedFenceSupplyCount(contributor, actionContext)
  const borrowedCapacity = isBorrowedFenceSourcePolicy(policy.sourcePolicy)
    ? borrowedFenceDonorCapTotal(policy.sourcePolicy)
    : undefined
  return {
    skipPayment: true,
    allowPalisades,
    allowedSegmentTypes: policy.allowedSegmentTypes,
    sourcePolicy: policy.sourcePolicy,
    segmentBounds: policy.segmentBounds,
    newPastureBounds: policy.newPastureBounds,
    newRegionBounds: policy.newRegionBounds,
    costPolicy: policy.costPolicy,
    pastureBounds: policy.pastureBounds,
    preserveAnimalTotals: policy.preserveAnimalTotals,
    connectionPolicy: policy.connectionPolicy,
    allowedNewRegionTiles: policy.allowedNewRegionTiles,
    allowTerrainInNewRegions: policy.allowTerrainInNewRegions,
    suppressTerrainRegions: policy.suppressTerrainRegions,
    ordinaryFenceBuildLimit: borrowedCapacity ?? getOwnOrdinaryFenceBuildLimit(player),
    availableOrdinaryFenceTokens:
      borrowedCapacity ?? getOwnOrdinaryFenceReserveCount(player) + selectedSupplyFences
        + fallbackFenceSupplyCount(contributor, actionContext),
    fenceSources,
  }
}

const fenceFail = (
  errorKey: string,
  policy?: FenceActionPolicy,
): ActionExecutionResult =>
  policy && hasFenceActionPolicy(policy)
    ? { type: 'fail', errorKey, recoverable: true }
    : { type: 'fail', errorKey }

export { getFenceCount, getPalisadeCount } from '../../domain/fence-segments'

export const canStartFencing = (
  actionHooks: ActionHookRegistry | undefined,
  state: GameState,
  player: PlayerState,
  actionContext?: Record<string, unknown>,
  source?: { space?: ActionSpace; sourceCard?: string },
): boolean => {
  if (actionContext?.preparedFence) return true
  const space = source?.space ?? state.actionSpaces?.find((entry) => entry.id === 'fencing')
    ?? { ...fenceAction, resources: player.resources, takenBy: [] }
  return hasAffordableFencePlan({ actionHooks, state, player, space, actionContext, sourceCard: source?.sourceCard })
}

type FencePayload = {
  edges?: string[]
  palisadeEdges?: string[]
  fenceSources?: Record<string, string>
}

type FencePlanPayload = FencePayload & { edges: string[]; palisadeEdges: string[] }

type FencePlanContext =
  Pick<ActionExecutionContext, 'state' | 'player' | 'actionHooks' | 'actionContext' | 'sourceCard'> & { space?: ActionSpace }

const positiveResources = (resources: Partial<Resource>): Partial<Resource> => {
  const result: Partial<Resource> = {}
  Object.entries(resources).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    result[key as keyof Resource] = value
  })
  return result
}

const computeFenceCostAdjustment = (
  actionHooks: ActionHookRegistry,
  state: GameState,
  player: PlayerState,
  newFenceEdges: string[],
  newPalisadeEdges: string[],
  space: ActionSpace | undefined,
  policy: FenceActionPolicy,
  actionContext?: Record<string, unknown>,
  sourceCard?: string,
  isIncluded?: Parameters<typeof collectFarmChoiceCostAdjustments>[7],
): {
  baseFreeFences: number
  freeFences: number
  extraWood: number
  springWoodSaved: number
  costAttribution: ActionCostAttribution[]
  trades: Trade[]
  bonuses: Bonus[]
  paymentResourceProviders: ComplexCost['paymentResourceProviders']
} => {
  const ordinaryReserve = fallbackOrdinaryReserve(player, policy)
  const contributedFreeFences = selectedFenceSupplyCount(player, actionContext) + fenceCostDiscountCount(actionContext)
    + (ordinaryReserve === undefined ? 0 : fallbackFenceUseCount(player, actionContext, newFenceEdges.length, ordinaryReserve))
  const fenceOverride = collectFarmChoiceCostAdjustments(
    actionHooks,
    state,
    player,
    'fence',
    { newFenceEdges, newPalisadeEdges },
    space,
    { actionContext, sourceCard },
    isIncluded,
  )
  const hookWood = fenceOverride.costs.wood ?? 0
  const hookFreeFences = Math.max(0, -hookWood)
  const springFreeFences = computeSpringFreeFences(
    state,
    player,
    newFenceEdges,
    policy,
    contributedFreeFences + hookFreeFences,
    Math.max(0, hookWood),
  )
  return {
    baseFreeFences: contributedFreeFences > 0 ? 0
      : computeSpringFreeFences(state, player, newFenceEdges, policy, 0, 0),
    freeFences: contributedFreeFences + hookFreeFences + springFreeFences,
    extraWood: Math.max(0, hookWood),
    springWoodSaved: springFreeFences * (policy.costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence),
    costAttribution: [...settleFenceContributions(player, actionContext, newFenceEdges.length,
      policy.costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence, ordinaryReserve).costAttribution,
    ...fenceOverride.costAttribution],
    trades: fenceOverride.trades,
    bonuses: fenceOverride.bonuses,
    paymentResourceProviders: fenceOverride.paymentResourceProviders,
  }
}

const computeSpringFreeFences = (
  state: GameState,
  _player: PlayerState,
  newFenceEdges: string[],
  policy: FenceActionPolicy,
  freeFencesBeforeSpring: number,
  extraWoodBeforeSpring: number,
): number => {
  if (!isThroughTheSeasonsSeason(state, 'spring')) return 0
  if (isBorrowedFenceSourcePolicy(policy.sourcePolicy)) return 0
  if (newFenceEdges.length <= 0) return 0
  const fenceWoodCost = policy.costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence
  if (fenceWoodCost <= 0) return 0
  const ordinaryWoodBeforeSpring =
    Math.max(0, newFenceEdges.length - freeFencesBeforeSpring) * fenceWoodCost +
    extraWoodBeforeSpring
  const maxFreeByPayment = Math.floor(Math.max(0, ordinaryWoodBeforeSpring - 1) / fenceWoodCost)
  return Math.max(0, Math.min(2, newFenceEdges.length, maxFreeByPayment))
}

const buildFencePaymentCost = (
  payableWoodCost: number,
  adjustment: {
    trades: Trade[]
    bonuses: Bonus[]
    paymentResourceProviders?: ComplexCost['paymentResourceProviders']
  },
  policy: FenceActionPolicy,
): ComplexCost => {
  const cost: ComplexCost = { fee: { wood: payableWoodCost } }
  if (adjustment.trades.length > 0) cost.trades = adjustment.trades
  if (adjustment.bonuses.length > 0) cost.bonuses = adjustment.bonuses
  if ((adjustment.paymentResourceProviders?.length ?? 0) > 0) {
    cost.paymentResourceProviders = adjustment.paymentResourceProviders
  }
  if (policy.paymentBudget) cost.paymentBudget = policy.paymentBudget
  return cost
}

const canAffordFencePayment = (
  player: PlayerState,
  paymentCost: ComplexCost,
  state: GameState,
): boolean =>
  PaymentSolver.canAffordTypedFlatCost(player, paymentCost, 'fencing', state)

const fencePaymentError = (
  ctx: FencePlanContext,
  payer: PlayerState,
  cost: ComplexCost,
  canReserve?: (resources: PaymentResourceMap) => boolean,
) => {
  const canPay = (player: PlayerState, paymentCost: ComplexCost, ignoreWoodReserve = false) => {
    if (!canReserve) return canAffordFencePayment(player, paymentCost, ctx.state)
    const players = ctx.state.players.map(p => p === ctx.player ? player : p)
    const solutions = PaymentSolver.computeOptions({ ...ctx.state, players },
      ctx.state.players.indexOf(ctx.player), paymentCost, { actionId: 'fence', costType: 'fencing' })
    return solutions.some(({ resourcesPaid }) => canReserve(ignoreWoodReserve ? { ...resourcesPaid, wood: 0 } : resourcesPaid))
  }
  if (canPay(payer, cost)) return null

  const wood = cost.fee?.wood ?? 0
  if (wood <= Math.min(payer.resources.wood, cost.paymentBudget?.wood ?? Infinity)) return 'log.payFail'
  const funded = { ...payer, resources: { ...payer.resources, wood: Math.max(payer.resources.wood, wood) } }
  const paymentBudget = { ...cost.paymentBudget }
  delete paymentBudget.wood
  return canPay(funded, { ...cost, paymentBudget }, true) ? 'NOT_ENOUGH_WOOD' : 'log.payFail'
}

export const quoteFenceSelection = (
  ctx: FencePlanContext,
  requestKey: string,
  payload: FenceSelectionPayload,
  canReserve?: (resources: PaymentResourceMap) => boolean,
): FenceSelectionQuote => {
  payload = parseFenceSelectionPayload(payload)
  const policy = borrowedPolicyWithCurrentCaps(ctx.state, ctx.player, readFenceActionPolicy(ctx.actionContext))
  const player = normalizePlayerFarm(ctx.player)
  const edges = [...new Set(payload.edges)]
  const palisadeEdges = [...new Set(payload.palisadeEdges ?? [])]
  if ([...edges, ...palisadeEdges].some(edge => !isFarmyardEdge(player, edge))) {
    throw new Error('Invalid fence edge')
  }
  const existing = new Set((player.fenceSegments ?? []).map(segment => segment.edge))
  const newFenceEdges = edges.filter(edge => !existing.has(edge))
  const newPalisadeEdges = palisadeEdges.filter(edge => !existing.has(edge))
  const adjustment = computeFenceCostAdjustment(requireActionHookRegistry(ctx.actionHooks),
    ctx.state, player, newFenceEdges, newPalisadeEdges, ctx.space, policy, ctx.actionContext, ctx.sourceCard)
  const extraWood = adjustment.extraWood
  const baseWoodCost = computeFenceWoodCost({
    fenceCount: newFenceEdges.length, palisadeCount: newPalisadeEdges.length,
    extraWood, freeFences: adjustment.freeFences, costPolicy: policy.costPolicy,
  })
  const woodCost = baseWoodCost
  const validated = playerBoard(ctx.state, ctx.state.players.indexOf(ctx.player)).farmyard.canBuildFence({
    edges, palisadeEdges, extraWood, freeFences: adjustment.freeFences,
    options: fenceValidationOptions(player, playerCanBuildPalisades(player), policy,
      payload.fenceSources, ctx.actionContext, ctx.player),
    lockedKeys: collectLockedFarmTileKeys(ctx.player),
  })
  const payer = validated.ok ? validated.player : ctx.player
  const paymentCost = buildFencePaymentCost(baseWoodCost, adjustment, policy)
  const paymentError = fencePaymentError(ctx, payer, paymentCost, validated.ok ? canReserve : undefined)
  const affordable = paymentError === null
  return { requestKey, woodCost, affordable, valid: validated.ok && affordable,
    error: !validated.ok ? validated.error?.code ?? 'log.fencingFail' : paymentError }
}

const countBorrowedFenceSources = (
  policy: FenceActionPolicy,
  newFenceEdges: string[],
  fenceSources: Record<string, string> | undefined,
): Map<string, number> => {
  const counts = new Map<string, number>()
  if (!isBorrowedFenceSourcePolicy(policy.sourcePolicy) || !fenceSources) return counts
  for (const edge of newFenceEdges) {
    const donorId = fenceSources[edge]
    if (!donorId) continue
    counts.set(donorId, (counts.get(donorId) ?? 0) + 1)
  }
  return counts
}

const readFencePayload = (value: unknown): FencePlanPayload => {
  const payload = isRecord(value) ? value : {}
  const stringsOf = (entry: unknown): string[] => Array.isArray(entry) ? entry : []
  return {
    edges: stringsOf(payload.edges),
    palisadeEdges: stringsOf(payload.palisadeEdges),
    fenceSources: isRecord(payload.fenceSources)
      ? Object.fromEntries(
          Object.entries(payload.fenceSources).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        )
      : undefined,
  }
}

const planFence = (
  ctx: FencePlanContext,
  { edges, palisadeEdges, fenceSources }: FencePlanPayload,
  policy: FenceActionPolicy,
) => {
  const currentPolicy = borrowedPolicyWithCurrentCaps(ctx.state, ctx.player, policy)
  const normalized = normalizePlayerFarm(ctx.player)
  const existingEdgeIds = new Set(
    (normalized.fenceSegments ?? []).map((seg) => seg.edge),
  )
  const costAdjustment = computeFenceCostAdjustment(
    requireActionHookRegistry(ctx.actionHooks),
    ctx.state,
    normalized,
    edges.filter((e) => !existingEdgeIds.has(e)),
    palisadeEdges.filter((e) => !existingEdgeIds.has(e)),
    ctx.space,
    currentPolicy,
    ctx.actionContext,
    ctx.sourceCard,
  )
  const { farmyard } = playerBoard(ctx.state, ctx.state.players.indexOf(ctx.player))
  const selection = {
    edges,
    palisadeEdges,
    options: fenceValidationOptions(
      normalized,
      playerCanBuildPalisades(normalized),
      currentPolicy,
      fenceSources,
      ctx.actionContext,
      ctx.player,
    ),
    lockedKeys: collectLockedFarmTileKeys(ctx.player),
  }
  return {
    currentPolicy,
    normalized,
    costAdjustment,
    baseValidated: farmyard.canBuildFence({ ...selection, freeFences: costAdjustment.baseFreeFences }),
    validated: farmyard.canBuildFence({
      ...selection,
      extraWood: costAdjustment.extraWood,
      freeFences: costAdjustment.freeFences,
    }),
  }
}

const fencePayment = (
  { currentPolicy, costAdjustment, baseValidated }: ReturnType<typeof planFence>,
  validated: Extract<FenceValidationResult<PlayerState>, { ok: true }>,
) => ({
  payer: validated.player,
  cost: buildFencePaymentCost(validated.payableWoodCost, costAdjustment, currentPolicy),
  sources: Object.keys(resolveActionCostAttribution(costAdjustment.costAttribution,
    { wood: baseValidated.ok ? baseValidated.payableWoodCost : validated.payableWoodCost },
    { wood: validated.payableWoodCost })),
})

const finalizeFence = (
  ctx: ActionMutationContext,
  payload: FencePlanPayload,
  paymentChoice: string | undefined,
  policy: FenceActionPolicy,
): ActionExecutionResult => {
  const { currentPolicy, normalized, costAdjustment, baseValidated, validated } = planFence(ctx, payload, policy)
  if (!validated.ok) {
    return fenceFail(validated.error?.code ?? 'log.fencingFail', currentPolicy)
  }
  const paymentCost = buildFencePaymentCost(
    validated.payableWoodCost,
    costAdjustment,
    currentPolicy,
  )
  const payer = validated.player
  const paymentError = fencePaymentError(ctx, payer, paymentCost)
  if (paymentError) return fenceFail(paymentError, currentPolicy)
  const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
    payer,
    paymentCost,
    'pay:fence',
    paymentChoice,
    { type: 'fail', errorKey: 'log.payFail' },
    'fencing',
    ctx.state,
  )
  if (payment.type !== 'selected') {
    return { type: 'fail', errorKey: 'log.payFail', recoverable: payment.type === 'fail' && payment.recoverable === true }
  }
  const previousPasture = getPastureTileKeys(ctx.player)
  const paymentId = crypto.randomUUID()
  const nextPlayer = JSON.parse(JSON.stringify(validated.player)) as PlayerState
  const contributor = nextPlayer
  const supplyUsage = isBorrowedFenceSourcePolicy(currentPolicy.sourcePolicy) ? []
    : settleFenceContributions(contributor, ctx.actionContext, validated.newFenceEdges.length,
      currentPolicy.costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence,
      fallbackOrdinaryReserve(normalized, currentPolicy)).supplyUsage
  for (const usage of supplyUsage) {
    const counters = contributor.cardStates[usage.sourceCard]?.counters
    if (counters) counters[usage.counterKey] = (counters[usage.counterKey] ?? 0) - usage.usedCount
  }
  const farmOperation = commitFarmOperation(ctx.player, { kind: 'fence', positions: validated.newPastures.flatMap(pasture => pasture.tiles ?? []), preparedPlayer: nextPlayer, sourceCardId: ctx.sourceCard }, ctx.eventSink)
  const costSources = recordActionCostAttribution(
    ctx.player,
    costAdjustment.costAttribution,
    { wood: baseValidated.ok ? baseValidated.payableWoodCost : validated.payableWoodCost },
    { wood: validated.payableWoodCost },
  )
  for (const [donorId, count] of countBorrowedFenceSources(
    currentPolicy,
    validated.newFenceEdges,
    payload.fenceSources,
  )) {
    const donor = findPlayerById(ctx.state, donorId)
    if (donor) addConsumedSupplyTokenCount(donor, 'fence', count)
  }
  const paidResources = positiveResources(payment.solution.resourcesPaid)
  const newSegmentByEdge = new Map(
    nextPlayer.fenceSegments
      .filter((segment) =>
        validated.newFenceEdges.includes(segment.edge) ||
        validated.newPalisadeEdges.includes(segment.edge),
      )
      .map((segment) => [segment.edge, segment]),
  )
  const builtFences = [
    ...validated.newFenceEdges,
    ...validated.newPalisadeEdges,
  ]
    .map((edge) => newSegmentByEdge.get(edge))
    .filter((segment): segment is FenceSegment => segment !== undefined)
  if (builtFences.length > 0) {
    ctx.eventSink?.emit<'farm.fenceBuilt'>({
      type: 'farm.fenceBuilt',
      actorPlayerId: ctx.player.id,
      targetPlayerId: ctx.player.id,
      paymentId,
      newlyUsedTiles: farmOperation.newlyUsedTiles,
      newlyEnclosedPastureTiles: getNewlyEnclosedPastureTiles(ctx.player, previousPasture),
      fences: builtFences,
      newFenceEdges: validated.newFenceEdges,
      newPastures: validated.newPastures,
    })
  }
  const extraData: Record<string, unknown> = {
    newFenceEdges: validated.newFenceEdges,
    newPalisadeEdges: validated.newPalisadeEdges,
    newPastures: validated.newPastures,
  }
  extraData.fenceSupplyUsage = supplyUsage
  for (const usage of supplyUsage) {
    if (usage.usedCount <= 0) continue
    ctx.eventSink?.emit<'farm.fenceConsumed'>({
      type: 'farm.fenceConsumed', sourceCardId: usage.sourceCard,
      count: usage.usedCount, reason: 'cardEffect',
    })
  }
  return {
    type: 'ok',
    farmOperations: [farmOperation],
    resourcesPaid: paidResources,
    extraData,
    internalChildren: {
      beforeHostListeners: [
        buildInternalPayChild({
          cost: paymentCost,
          costType: 'fencing',
          optionPrefix: 'pay:fence',
          paymentChoice,
          paymentId,
          sourceCard: ctx.sourceCard,
          sourceActionId: ctx.space.id,
          candidateMetadataByFeeIndex: { 0: { originalFeeIndex: 0, sources: costSources } },
          ...(costAdjustment.springWoodSaved > 0 ? {
            seasonalAdjustments: [{ season: 'spring', resources: { wood: -costAdjustment.springWoodSaved } }],
          } : {}),
        }),
      ],
    },
  }
}

const isWithin = (count: number, bounds?: { min?: number; max?: number }): boolean =>
  count >= (bounds?.min ?? 0) && count <= (bounds?.max ?? Infinity)

const numbersBetween = (first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index)

const remember = <Value>(compute: (count: number) => Value) => {
  const known = new Map<number, Value>()
  return (count: number): Value => {
    if (!known.has(count)) known.set(count, compute(count))
    return known.get(count)!
  }
}

const hasAffordableFencePlan = (context: ActionExecutionContext): boolean => {
  const { state, player, space, actionContext, sourceCard } = context
  const policy = borrowedPolicyWithCurrentCaps(state, player, readFenceActionPolicy(actionContext))
  const existing = new Set((player.fenceSegments ?? []).map((segment) => segment.edge))
  const selectable = getFarmyardEdgeIds(player).filter((edge) => !existing.has(edge))
  const ordinaryReserve = fallbackOrdinaryReserve(player, policy)
  const fallbackSupply = ordinaryReserve === undefined ? 0 : fallbackFenceSupplyCount(player, actionContext)
  const maxFence = !policy.allowedSegmentTypes || policy.allowedSegmentTypes.includes('fence')
    ? Math.min(sourceOrdinaryCapacity(player, policy, selectedFenceSupplyCount(player, actionContext), fallbackSupply), selectable.length,
      policy.segmentBounds?.fence?.max ?? Infinity) : 0

  const actionHooks = requireActionHookRegistry(context.actionHooks)
  const costContext = { actionHooks, state, player, space, sourceCard, actionContext, actionId: 'fence', phase: 'computeCosts' as const }
  const factors = new Set(getMatchingListeners(costContext).map(({ registration }) => registration.fenceCostVariesBy))
  if (actionHooks.hasMatching(costContext)) factors.add(undefined)
  if (fallbackSupply > 0 || isThroughTheSeasonsSeason(state, 'spring')) factors.add('count')
  const edgeCosts = new Map(factors.has('edge') ? selectable.map((edge) => [edge, collectFarmChoiceCostAdjustments(actionHooks, state, player,
    'fence', { newFenceEdges: [edge], newPalisadeEdges: [] }, space, { actionContext, sourceCard }).costs.wood ?? 0]) : [])
  const edgeCost = (edge: string): number => edgeCosts.get(edge) ?? 0
  const border = playerCanBuildPalisades(player) && !isBorrowedFenceSourcePolicy(policy.sourcePolicy)
    && (!policy.allowedSegmentTypes || policy.allowedSegmentTypes.includes('palisade'))
    ? selectable.filter((edge) => isFarmyardBorderEdge(player, edge)).sort((left, right) => edgeCost(right) - edgeCost(left)) : []

  const fewestPalisades = (total: number, onBorder: number, bounds: FenceSegmentBounds = policy.segmentBounds ?? {}): number | undefined =>
    numbersBetween(Math.max(0, total - maxFence), Math.min(onBorder, total)).find((palisades) =>
      isWithin(total - palisades, bounds.fence) && isWithin(palisades, bounds.palisade) && isWithin(total, bounds.total))
  type Plan = [fences: string[], palisades: string[]]
  const priceOf = ([fences, palisades]: Plan, isIncluded?: Parameters<typeof computeFenceCostAdjustment>[9]): ComplexCost => {
    const adjustment = computeFenceCostAdjustment(actionHooks, state, player, fences, palisades, space, policy, actionContext, sourceCard, isIncluded)
    const wood = computeFenceWoodCost({ fenceCount: fences.length, palisadeCount: palisades.length,
      extraWood: adjustment.extraWood, freeFences: adjustment.freeFences, costPolicy: policy.costPolicy })
    return buildFencePaymentCost(wood, adjustment, policy)
  }
  const woodLimits = new Map<string, { payable: number; unpayable: number }>()
  const canAfford = (price: ComplexCost, wood = price.fee?.wood ?? 0): boolean => {
    const terms = JSON.stringify({ ...price, fee: undefined })
    const limits = woodLimits.get(terms) ?? { payable: -1, unpayable: Infinity }
    if (wood > limits.payable && wood < limits.unpayable) {
      limits[canAffordFencePayment(player, { ...price, fee: { wood } }, state) ? 'payable' : 'unpayable'] = wood
      woodLimits.set(terms, limits)
    }
    return wood <= limits.payable
  }

  const cheapestFirst = [...selectable].sort((left, right) => edgeCost(left) - edgeCost(right))
  const mostSegments = Math.min(maxFence + border.length, policy.segmentBounds?.total?.max ?? Infinity)
  const isTotalPossible = remember((total): boolean => {
    const palisades = Math.max(0, total - maxFence)
    if (total > mostSegments) return false
    if (factors.has(undefined)) return true
    if (palisades > 0 && !isTotalPossible(total - 1)) return false
    const cheapest: Plan = [cheapestFirst.slice(0, total - palisades), border.slice(0, palisades)]
    return canAfford(priceOf(cheapest, ({ fenceCostVariesBy }) => fenceCostVariesBy !== 'pasture'))
  })
  const fewestNewSegments = getPastureBorderKeys(player).size > 0 ? 1 : Math.max(1, 4 - existing.size)
  const fewestSegments = numbersBetween(fewestNewSegments, mostSegments)
    .find((total) => fewestPalisades(total, border.length) !== undefined && isTotalPossible(total))
  if (fewestSegments === undefined) return false

  const lockedKeys = collectLockedFarmTileKeys(player)
  const lenders = isBorrowedFenceSourcePolicy(policy.sourcePolicy)
    ? Object.entries(policy.sourcePolicy.donorCaps).flatMap(([donorId, cap]) => Array.from({ length: cap }, () => donorId)) : undefined
  const { farmyard } = boardForPlayer(state, player)
  const options = fenceValidationOptions(player, playerCanBuildPalisades(player), policy, undefined, actionContext)
  const cheapestPlan = (edges: string[]): Plan | undefined => {
    const onBorder = border.filter((edge) => edges.includes(edge))
    const palisades = fewestPalisades(edges.length, onBorder.length)
    return palisades === undefined ? undefined
      : [edges.filter((edge) => !onBorder.includes(edge)).concat(onBorder.slice(palisades)), onBorder.slice(0, palisades)]
  }
  const canBuild = ([edges, palisadeEdges]: Plan): boolean =>
    farmyard.canBuildFence({ edges, palisadeEdges, lockedKeys, options: {
      ...options,
      fenceSources: lenders && Object.fromEntries(edges.map((edge, index) => [edge, lenders[index]!])),
    } }).ok

  if (fewestSegments <= 2 &&
    !numbersBetween(3, mostSegments).some(total => fewestPalisades(total, border.length) !== undefined && isTotalPossible(total))) {
    for (const edges of shortFenceLayouts(player, selectable, mostSegments)) {
      const plan = cheapestPlan(edges)
      if (plan && canBuild(plan) && canAfford(priceOf(plan))) return true
    }
    return false
  }

  const used = new Set([...player.roomTiles, ...player.fields, ...policy.allowTerrainInNewRegions ? [] : player.farmTerrain ?? []].map(positionKey))
  const isOpen = (tile: FarmTilePosition) => !used.has(positionKey(tile)) && !lockedKeys.has(positionKey(tile))
  if (policy.preserveAnimalTotals) {
    const previous = cheapestPlan(previousPastureEdges(player))
    if (previous && canAfford(priceOf(previous)) && canBuild(previous)) return true
  }
  const layouts = createPastureLayouts(player, isOpen,
    (edge) => `${border.includes(edge)}|${edgeCost(edge)}`, policy)
  const unpayableKinds = new Set<string>()
  let fewestUnpayablePastures = Infinity
  const isWanted: PastureLayoutFilter = ({ kind, newlyEnclosed, edgeCount }) =>
    newlyEnclosed < fewestUnpayablePastures && edgeCount >= fewestSegments && isTotalPossible(edgeCount) && !unpayableKinds.has(kind)
  const pricedByKind = !factors.has(undefined)
  const canBuildAny = (candidates: Iterable<PastureLayout>): boolean => {
    for (const { kind, newlyEnclosed, edges } of candidates) {
      const plan = cheapestPlan(edges)
      if (!plan) continue
      const price = priceOf(plan)
      if (canAfford(price)) {
        if (canBuild(plan)) return true
      } else if (pricedByKind) {
        unpayableKinds.add(kind)
        if (factors.has('pasture') && !canAfford(price, 0)) fewestUnpayablePastures = newlyEnclosed
      }
    }
    return false
  }

  if (canBuildAny(layouts.withOnlyBorderFences(isWanted)) || canBuildAny(layouts.withOneNewPasture(isWanted))) return true
  const counts = [policy.newPastureBounds?.count, policy.newRegionBounds?.count, policy.pastureBounds?.newPastures]
  if ((!layouts.canDivide && fewestUnpayablePastures <= 2) || counts.some((bounds) => (bounds?.max ?? Infinity) <= 1)) return false
  if (policy.preserveAnimalTotals || policy.newPastureBounds?.totalSize || policy.newRegionBounds?.totalSize
    || policy.pastureBounds?.newPastureSize || (policy.pastureBounds?.changedPastures?.min ?? 0) > 1
    || counts.some((bounds) => (bounds?.min ?? 0) > 1)) {
    return canBuildAny(layouts.withAllPartitions(fewestSegments, mostSegments, (layout) => layout.newPastures > 1 && isWanted(layout)))
  }
  return (factors.has('count') || !pricedByKind || (policy.segmentBounds?.fence?.min ?? 0) > 1 || (policy.segmentBounds?.total?.min ?? 0) > 1)
    && canBuildAny(layouts.withSeveralNewPastures(Math.min(maxFence, mostSegments), isWanted))
}

export const fenceAction: ActionDefinition = {
  id: 'fence',
  nameKey: 'actions.fencing.name',
  descriptionKey: 'actions.fencing.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) =>
    canStartFencing(context?.actionHooks, state, player, context?.actionContext, context),
  costPreview: {
    getBaseCost: () => ({ wood: minimumFenceSegments }),
    canExecute: (ctx) =>
      canStartFencing(ctx.actionHooks, ctx.state, ctx.player, ctx.actionContext, { space: ctx.space, sourceCard: ctx.sourceCard }),
  },
  previewEffect: (context) => {
    const { player, actionContext, previewMode } = context
    const policy = readFenceActionPolicy(actionContext)
    const kinds: FenceSegmentType[] = policy.allowedSegmentTypes ?? ['fence', ...(previewMode !== 'base' && playerCanBuildPalisades(player) ? ['palisade' as const] : [])]
    const segments = kinds.map(kind => ({ kind, woodCost: policy.costPolicy?.[kind]?.wood ?? defaultFenceWoodCosts[kind], ...policy.segmentBounds?.[kind] }))
    const fixedWood = Math.max(0, policy.costPolicy?.fixedWood ?? 0)
    const freeFences = previewMode === 'base' ? 0 : selectedFenceSupplyCount(player, actionContext)
      + fenceCostDiscountCount(actionContext) + Math.max(0, -(context.costs?.wood ?? 0))
    const woodDiscounts = []
    if (previewMode !== 'base' && (fixedWood || segments.some(segment => segment.woodCost > 0))) {
      for (const trade of context.costTrades ?? []) {
        const wood = trade.to.wood ?? 0
        if (wood <= 0) continue
        const from = positiveResources(trade.from)
        if (Object.keys(from).length) woodDiscounts.push({ from, wood, max: trade.max })
        else if (trade.max) woodDiscounts.push({ wood: wood * trade.max })
      }
      for (const bonus of context.costBonuses ?? []) {
        const optionalSource = bonus.sources?.[0]
        if (!bonus.optional || !optionalSource) continue
        const wood = Math.max(bonus.discount?.wood ?? 0, ...(bonus.choices ?? []).map(choice => choice.discount.wood ?? 0))
        if (wood > 0) woodDiscounts.push({ optionalSource, wood })
      }
    }
    return {
      kind: 'fencePlan', segments, totalBounds: policy.segmentBounds?.total, fixedWood, freeFences,
      ...(woodDiscounts.length ? { woodDiscounts } : {}),
      borrowed: isBorrowedFenceSourcePolicy(policy.sourcePolicy), paymentBudget: policy.paymentBudget,
    }
  },
  projectInteractionRequest: ({ afterAnytime, ...context }, request) => {
    const farmPayload = context.actionContext?.farmPayload
    if (!afterAnytime || request.kind !== 'choice' || !farmPayload) return { request }
    const plan = planFence(context, readFencePayload(farmPayload), readFenceActionPolicy(context.actionContext))
    if (!plan.validated.ok) return { request: { ...request, options: refreshChoiceOptions(request.options, []) } }
    const { payer, cost, sources } = fencePayment(plan, plan.validated)
    return {
      request: PaymentSolver.refreshCostPaymentChoice(request, payer, cost, 'pay:fence', {
        costType: 'fencing', state: context.state, extraSourcesForSolution: () => sources,
      }),
    }
  },
  execute: (context): ActionExecutionResult => {
    const { state, player, sourceCard, actionContext } = context
    if (actionContext?.preparedFence) {
      return fenceAction.resolveChoice!(context, 'confirm', readFencePayload(actionContext.preparedFence))
    }
    const idx = state.players.indexOf(player)
    const policy = readFenceActionPolicy(actionContext)
    if (
      isThroughTheSeasonsSeason(state, 'spring') &&
      !sourceCard &&
      !hasCanStartPolicy(policy) &&
      !canStartFencing(context.actionHooks, state, player, actionContext, context)
    ) {
      return { type: 'fail', errorKey: 'log.payFail' }
    }
    const farm = playerBoard(state, idx).farmInteraction.selectableTiles('fence', {
      actionContext,
    })
    return {
      type: 'request',
      request: {
        kind: 'farm-select',
        farm,
        options: [
          { value: 'confirm', labelKey: 'ui.interactionFenceConfirm' },
        ],
      },
      promptKey: 'ui.interactionFenceSelect',
      promptParams: policy.promptHintKey ? { hintKey: policy.promptHintKey } : undefined,
    }
  },
  resolveChoice: (ctx, choice, payload): ActionExecutionResult => {
    const policy = readFenceActionPolicy(ctx.actionContext)
    if (choice === 'cancel') {
      return {
        type: 'fail',
        errorKey: 'log.fencingFail',
        recoverable: true,
      }
    }

    if (choice.startsWith('pay:fence:')) {
      const farmPayload = ctx.actionContext?.farmPayload
      if (!farmPayload) return { type: 'fail', errorKey: 'log.fencingFail' }
      return finalizeFence(ctx, readFencePayload(farmPayload), choice, policy)
    }

    if (payload && choice === 'confirm') {
      const selection = readFencePayload(payload)
      const plan = planFence(ctx, selection, policy)
      if (!plan.validated.ok) {
        return { type: 'fail', errorKey: plan.validated.error?.code ?? 'log.fencingFail', recoverable: true }
      }
      const { payer, cost, sources } = fencePayment(plan, plan.validated)
      const paymentError = fencePaymentError(ctx, payer, cost)
      if (paymentError) return { type: 'fail', errorKey: paymentError, recoverable: true }
      const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
        payer,
        cost,
        'pay:fence',
        undefined,
        { type: 'fail', errorKey: 'log.payFail', recoverable: true },
        'fencing',
        ctx.state,
        sources,
      )
      if (payment.type === 'request') {
        return {
          type: 'request',
          request: payment.request,
          promptKey: payment.promptKey,
          extraData: { actionContextWrite: { farmPayload: selection } },
        }
      }
      if (payment.type === 'fail') return payment
      return finalizeFence(ctx, selection, undefined, policy)
    }

    return { type: 'fail', errorKey: 'log.fencingFail', recoverable: true }
  },
}
