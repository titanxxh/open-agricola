import { parseFenceSelectionPayload } from '../../contract/protocol/farm-selection'
import type { FenceSelectionPayload, FenceSelectionQuote } from '../../contract/protocol/game'
import { commitFarmOperation } from '../../domain/farm-operations'
import { getPastureTileKeys, getNewlyEnclosedPastureTiles } from '../../domain/farmyard-usage'
import { getPastureBorderKeys } from '../../domain/farmyard-space-states'
import { createPastureLayouts, type PastureLayout, type PastureLayoutFilter } from '../../domain/pasture-layouts'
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
import { resolveBuildPlayers } from '../helpers/build-players'
import { candidateBuildFarmPlayers, withTargetFarm } from '../helpers/target-farm'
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
import { computeFencedRegions } from '../../domain/farmyard-regions'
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
  if (actionContext?.targetFarmPlayerId === undefined && state.team?.configuration.cooperationRules) {
    return candidateBuildFarmPlayers({ state, player, actionContext }).some(farmOwner =>
      canStartFencing(actionHooks, state, player, withTargetFarm(actionContext, farmOwner.id), source))
  }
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
  protectedWood = 0,
): ComplexCost => {
  const cost: ComplexCost = { fee: { wood: payableWoodCost }, ...(protectedWood > 0 ? { protectedFee: { wood: protectedWood } } : {}) }
  if (adjustment.trades.length > 0) cost.trades = adjustment.trades
  if (adjustment.bonuses.length > 0) cost.bonuses = adjustment.bonuses
  if ((adjustment.paymentResourceProviders?.length ?? 0) > 0) {
    cost.paymentResourceProviders = adjustment.paymentResourceProviders
  }
  if (policy.paymentBudget) cost.paymentBudget = policy.paymentBudget
  return cost
}

const partnerFenceSurcharge = (builder: PlayerState, farmOwner: PlayerState, fences: number, palisades: number) =>
  builder.id === farmOwner.id ? 0 : Math.ceil((fences + palisades) / 3)

const canAffordFencePayment = (
  player: PlayerState,
  paymentCost: ComplexCost,
  state: GameState,
): boolean =>
  PaymentSolver.canAffordTypedFlatCost(player, paymentCost, 'fencing', state)

export const quoteFenceSelection = (
  ctx: FencePlanContext,
  requestKey: string,
  payload: FenceSelectionPayload,
): FenceSelectionQuote => {
  payload = parseFenceSelectionPayload(payload)
  const roles = resolveBuildPlayers(ctx)
  if (!roles) throw new Error('Invalid target farm')
  const { builder, farmOwner } = roles
  const policy = borrowedPolicyWithCurrentCaps(ctx.state, farmOwner, readFenceActionPolicy(ctx.actionContext))
  const player = normalizePlayerFarm(farmOwner)
  const edges = [...new Set(payload.edges)]
  const palisadeEdges = [...new Set(payload.palisadeEdges ?? [])]
  if ([...edges, ...palisadeEdges].some(edge => !isFarmyardEdge(player, edge))) {
    throw new Error('Invalid fence edge')
  }
  const existing = new Set((player.fenceSegments ?? []).map(segment => segment.edge))
  const newFenceEdges = edges.filter(edge => !existing.has(edge))
  const newPalisadeEdges = palisadeEdges.filter(edge => !existing.has(edge))
  const adjustment = computeFenceCostAdjustment(requireActionHookRegistry(ctx.actionHooks),
    ctx.state, builder === farmOwner ? player : builder, newFenceEdges, newPalisadeEdges, ctx.space, policy, ctx.actionContext, ctx.sourceCard)
  const extraWood = adjustment.extraWood
  const baseWoodCost = computeFenceWoodCost({
    fenceCount: newFenceEdges.length, palisadeCount: newPalisadeEdges.length,
    extraWood, freeFences: adjustment.freeFences, costPolicy: policy.costPolicy,
  })
  const surcharge = partnerFenceSurcharge(builder, farmOwner, newFenceEdges.length, newPalisadeEdges.length)
  let woodCost = baseWoodCost + surcharge
  const validated = playerBoard(ctx.state, ctx.state.players.indexOf(farmOwner)).farmyard.canBuildFence({
    edges, palisadeEdges, extraWood, freeFences: adjustment.freeFences,
    options: fenceValidationOptions(player, playerCanBuildPalisades(builder, player), policy,
      payload.fenceSources, ctx.actionContext, builder),
    lockedKeys: collectLockedFarmTileKeys(farmOwner),
  })
  const payer = validated.ok && builder === farmOwner ? validated.player : builder
  const paymentCost = buildFencePaymentCost(baseWoodCost, adjustment, policy, surcharge)
  const affordable = canAffordFencePayment(payer, paymentCost, ctx.state)
  if (builder !== farmOwner && affordable) {
    const options = PaymentSolver.computeOptions(ctx.state, ctx.state.players.indexOf(builder), paymentCost, { actionId: 'fence', costType: 'fencing' })
    woodCost = Math.min(...options.map(option => (option.resourcesPaid.wood ?? 0) +
      (option.paymentResourceCovers ?? []).reduce((sum, cover) => sum + (cover.costResource === 'wood' ? cover.costAmount : 0), 0)))
  }
  return { requestKey, woodCost, affordable, valid: validated.ok && affordable,
    error: !validated.ok ? validated.error?.code ?? 'log.fencingFail' : affordable ? null : 'NOT_ENOUGH_WOOD' }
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
  const roles = resolveBuildPlayers(ctx)
  if (!roles) return undefined
  const { builder, farmOwner } = roles
  const currentPolicy = borrowedPolicyWithCurrentCaps(ctx.state, farmOwner, policy)
  const normalized = normalizePlayerFarm(farmOwner)
  const existingEdgeIds = new Set(
    (normalized.fenceSegments ?? []).map((seg) => seg.edge),
  )
  const costAdjustment = computeFenceCostAdjustment(
    requireActionHookRegistry(ctx.actionHooks),
    ctx.state,
    builder === farmOwner ? normalized : builder,
    edges.filter((e) => !existingEdgeIds.has(e)),
    palisadeEdges.filter((e) => !existingEdgeIds.has(e)),
    ctx.space,
    currentPolicy,
    ctx.actionContext,
    ctx.sourceCard,
  )
  const { farmyard } = playerBoard(ctx.state, ctx.state.players.indexOf(farmOwner))
  const selection = {
    edges,
    palisadeEdges,
    options: fenceValidationOptions(
      normalized,
      playerCanBuildPalisades(builder, normalized),
      currentPolicy,
      fenceSources,
      ctx.actionContext,
      builder,
    ),
    lockedKeys: collectLockedFarmTileKeys(farmOwner),
  }
  return {
    builder,
    farmOwner,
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
  { builder, farmOwner, currentPolicy, costAdjustment, baseValidated }: NonNullable<ReturnType<typeof planFence>>,
  validated: Extract<FenceValidationResult<PlayerState>, { ok: true }>,
) => ({
  payer: builder === farmOwner ? validated.player : builder,
  cost: buildFencePaymentCost(validated.payableWoodCost, costAdjustment, currentPolicy,
    partnerFenceSurcharge(builder, farmOwner, validated.newFenceEdges.length, validated.newPalisadeEdges.length)),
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
  const plan = planFence(ctx, payload, policy)
  if (!plan) return { type: 'fail', errorKey: 'log.fencingFail', recoverable: true }
  const { builder, farmOwner, currentPolicy, normalized, costAdjustment, baseValidated, validated } = plan
  if (!validated.ok) {
    return fenceFail(validated.error?.code ?? 'log.fencingFail', currentPolicy)
  }
  const paymentCost = buildFencePaymentCost(
    validated.payableWoodCost,
    costAdjustment,
    currentPolicy,
    partnerFenceSurcharge(builder, farmOwner, validated.newFenceEdges.length, validated.newPalisadeEdges.length),
  )
  const payer = builder === farmOwner ? validated.player : builder
  if (!canAffordFencePayment(payer, paymentCost, ctx.state)) {
    return fenceFail('NOT_ENOUGH_WOOD', currentPolicy)
  }
  const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
    payer,
    paymentCost,
    'pay:fence',
    paymentChoice,
    { type: 'fail', errorKey: 'log.fencingFail' },
    'fencing',
    ctx.state,
  )
  if (payment.type !== 'selected') {
    return { type: 'fail', errorKey: 'log.fencingFail', recoverable: payment.type === 'fail' && payment.recoverable === true }
  }
  const previousPasture = getPastureTileKeys(farmOwner)
  const paymentId = crypto.randomUUID()
  const nextPlayer = JSON.parse(JSON.stringify(validated.player)) as PlayerState
  const ownerNeedsReorganize = builder.id !== farmOwner.id && farmOwner.pastures.some(pasture =>
    (pasture.animalCount ?? 0) > 0 && !nextPlayer.pastures.some(next =>
      (next.tiles?.length ?? 0) === (pasture.tiles?.length ?? 0)
      && (pasture.tiles ?? []).every(tile => (next.tiles ?? []).some(candidate => candidate.row === tile.row && candidate.col === tile.col)),
    ))
  if (builder.id !== farmOwner.id) nextPlayer.resources = { ...farmOwner.resources }
  const contributor = builder === farmOwner ? nextPlayer : builder
  const supplyUsage = isBorrowedFenceSourcePolicy(currentPolicy.sourcePolicy) ? []
    : settleFenceContributions(contributor, ctx.actionContext, validated.newFenceEdges.length,
      currentPolicy.costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence,
      fallbackOrdinaryReserve(normalized, currentPolicy)).supplyUsage
  for (const usage of supplyUsage) {
    const counters = contributor.cardStates[usage.sourceCard]?.counters
    if (counters) counters[usage.counterKey] = (counters[usage.counterKey] ?? 0) - usage.usedCount
  }
  const farmOperation = commitFarmOperation(farmOwner, { kind: 'fence', positions: validated.newPastures.flatMap(pasture => pasture.tiles ?? []), preparedPlayer: nextPlayer, sourceCardId: ctx.sourceCard }, ctx.eventSink, builder)
  const costSources = recordActionCostAttribution(
    builder,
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
      actorPlayerId: builder.id,
      targetPlayerId: farmOwner.id,
      paymentId,
      newlyUsedTiles: farmOperation.newlyUsedTiles,
      newlyEnclosedPastureTiles: getNewlyEnclosedPastureTiles(farmOwner, previousPasture),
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
      ...(ownerNeedsReorganize ? { afterHostListeners: [{ actionId: 'reorganize', targetPlayerId: farmOwner.id }] } : {}),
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

const fencedRegionPattern = (player: PlayerState, edges: Set<string>): string =>
  computeFencedRegions(edges, player).map((region) => region.fenced).join()

const edgesEnclosingNothingFirst = (
  player: PlayerState,
  builtEdges: Iterable<string>,
  edges: readonly string[],
): string[] => {
  const built = new Set(builtEdges)
  const pattern = fencedRegionPattern(player, built)
  const enclosingNothing = new Set(edges.filter((edge) => {
    built.add(edge)
    if (fencedRegionPattern(player, built) === pattern) return true
    built.delete(edge)
    return false
  }))
  return [...enclosingNothing, ...edges.filter((edge) => !enclosingNothing.has(edge))]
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
  const { state, space, actionContext, sourceCard } = context
  const roles = resolveBuildPlayers(context)
  if (!roles) return false
  const { builder, farmOwner: player } = roles
  const policy = borrowedPolicyWithCurrentCaps(state, player, readFenceActionPolicy(actionContext))
  const existing = new Set((player.fenceSegments ?? []).map((segment) => segment.edge))
  const selectable = getFarmyardEdgeIds(player).filter((edge) => !existing.has(edge))
  const ordinaryReserve = fallbackOrdinaryReserve(player, policy)
  const fallbackSupply = ordinaryReserve === undefined ? 0 : fallbackFenceSupplyCount(builder, actionContext)
  const maxFence = !policy.allowedSegmentTypes || policy.allowedSegmentTypes.includes('fence')
    ? Math.min(sourceOrdinaryCapacity(player, policy, selectedFenceSupplyCount(builder, actionContext), fallbackSupply), selectable.length,
      policy.segmentBounds?.fence?.max ?? Infinity) : 0

  const actionHooks = requireActionHookRegistry(context.actionHooks)
  const costContext = { actionHooks, state, player: builder, space, sourceCard, actionContext, actionId: 'fence', phase: 'computeCosts' as const }
  const factors = new Set(getMatchingListeners(costContext).map(({ registration }) => registration.fenceCostVariesBy))
  if (actionHooks.hasMatching(costContext)) factors.add(undefined)
  if (fallbackSupply > 0 || isThroughTheSeasonsSeason(state, 'spring')) factors.add('count')
  const edgeCosts = new Map(factors.has('edge') ? selectable.map((edge) => [edge, collectFarmChoiceCostAdjustments(actionHooks, state, builder,
    'fence', { newFenceEdges: [edge], newPalisadeEdges: [] }, space, { actionContext, sourceCard }).costs.wood ?? 0]) : [])
  const edgeCost = (edge: string): number => edgeCosts.get(edge) ?? 0
  const border = playerCanBuildPalisades(builder, player) && !isBorrowedFenceSourcePolicy(policy.sourcePolicy)
    && (!policy.allowedSegmentTypes || policy.allowedSegmentTypes.includes('palisade'))
    ? selectable.filter((edge) => isFarmyardBorderEdge(player, edge)).sort((left, right) => edgeCost(right) - edgeCost(left)) : []

  const fewestPalisades = (total: number, onBorder: number, bounds: FenceSegmentBounds = policy.segmentBounds ?? {}): number | undefined =>
    numbersBetween(Math.max(0, total - maxFence), Math.min(onBorder, total)).find((palisades) =>
      isWithin(total - palisades, bounds.fence) && isWithin(palisades, bounds.palisade) && isWithin(total, bounds.total))
  type Plan = [fences: string[], palisades: string[]]
  const priceOf = ([fences, palisades]: Plan, isIncluded?: Parameters<typeof computeFenceCostAdjustment>[9]): ComplexCost => {
    const adjustment = computeFenceCostAdjustment(actionHooks, state, builder, fences, palisades, space, policy, actionContext, sourceCard, isIncluded)
    const wood = computeFenceWoodCost({ fenceCount: fences.length, palisadeCount: palisades.length,
      extraWood: adjustment.extraWood, freeFences: adjustment.freeFences, costPolicy: policy.costPolicy })
    return buildFencePaymentCost(wood, adjustment, policy, partnerFenceSurcharge(builder, player, fences.length, palisades.length))
  }
  const woodLimits = new Map<string, { payable: number; unpayable: number }>()
  const canAfford = (price: ComplexCost, wood = price.fee?.wood ?? 0): boolean => {
    const terms = JSON.stringify({ ...price, fee: undefined })
    const limits = woodLimits.get(terms) ?? { payable: -1, unpayable: Infinity }
    if (wood > limits.payable && wood < limits.unpayable) {
      limits[canAffordFencePayment(builder, { ...price, fee: { wood } }, state) ? 'payable' : 'unpayable'] = wood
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
  const options = fenceValidationOptions(player, playerCanBuildPalisades(builder, player), policy, undefined, actionContext, builder)
  const cheapestPlan = (edges: string[], segmentBounds = policy.segmentBounds): Plan | undefined => {
    const onBorder = border.filter((edge) => edges.includes(edge))
    const palisades = fewestPalisades(edges.length, onBorder.length, segmentBounds)
    return palisades === undefined ? undefined
      : [edges.filter((edge) => !onBorder.includes(edge)).concat(onBorder.slice(palisades)), onBorder.slice(0, palisades)]
  }
  const canBuildWithin = (edges: string[], segmentBounds = policy.segmentBounds): boolean => {
    const plan = cheapestPlan(edges, segmentBounds)
    return plan !== undefined && canAfford(priceOf(plan)) && farmyard.canBuildFence({ edges: plan[0], palisadeEdges: plan[1], lockedKeys,
      options: { ...options, segmentBounds, preserveAnimalTotals: false,
        fenceSources: lenders && Object.fromEntries(plan[0].map((edge, index) => [edge, lenders[index]!])) } }).ok
  }

  const canBuild = (edges: string[]): boolean => {
    if (canBuildWithin(edges)) return true
    const missing = fewestSegments - edges.length
    if (missing <= 0 || !canBuildWithin(edges, {})) return false
    const extras = edgesEnclosingNothingFirst(player, [...existing, ...edges], cheapestFirst.filter((edge) => !edges.includes(edge)))
    return canBuildWithin([...edges, ...extras.slice(0, missing)])
  }

  const used = new Set([...player.roomTiles, ...player.fields, ...policy.allowTerrainInNewRegions ? [] : player.farmTerrain ?? []].map(positionKey))
  const layouts = createPastureLayouts(player, (tile) => !used.has(positionKey(tile)) && !lockedKeys.has(positionKey(tile)),
    (edge) => `${border.includes(edge)}|${edgeCost(edge)}`, policy.connectionPolicy !== 'allowDisconnected')
  const unpayableKinds = new Set<string>()
  let fewestUnpayablePastures = Infinity
  const isWanted: PastureLayoutFilter = ({ kind, newPastures, edgeCount }) =>
    newPastures < fewestUnpayablePastures && isTotalPossible(edgeCount) && !unpayableKinds.has(kind)
  const canBuildAny = (layouts: Iterable<PastureLayout>, hasOnePricePerKind: boolean): boolean => {
    for (const { kind, newPastures, edges } of layouts) {
      const plan = cheapestPlan(edges, {})
      const price = plan && priceOf(plan)
      if (price && canAfford(price)) {
        if (canBuild(edges)) return true
      } else if (hasOnePricePerKind) {
        unpayableKinds.add(kind)
        if (price && factors.has('pasture') && !canAfford({ ...price, protectedFee: undefined }, 0)) fewestUnpayablePastures = newPastures
      }
    }
    return false
  }

  return existing.size > 0 && hasCanStartPolicy(policy) && edgesEnclosingNothingFirst(player, existing, cheapestFirst).some((edge) => canBuild([edge]))
    || canBuildAny(layouts.withOneNewPasture(isWanted), !factors.has(undefined))
    || (factors.has('count') || factors.has(undefined))
      && [policy.newPastureBounds?.count, policy.newRegionBounds?.count, policy.pastureBounds?.newPastures].every((bounds) => (bounds?.max ?? Infinity) > 1)
      && fewestUnpayablePastures > 2
      && canBuildAny(layouts.withSeveralNewPastures(Math.min(maxFence, mostSegments), isWanted), true)
}

export const fenceAction: ActionDefinition = {
  id: 'fence',
  farmBuild: { kinds: ['fences'] },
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
    const { player: builder, actionContext, previewMode } = context
    const roles = resolveBuildPlayers(context)
    if (!roles) return
    const player = roles.farmOwner
    const policy = readFenceActionPolicy(actionContext)
    const kinds: FenceSegmentType[] = policy.allowedSegmentTypes ?? ['fence', ...(previewMode !== 'base' && playerCanBuildPalisades(builder, player) ? ['palisade' as const] : [])]
    return { kind: 'fencePlan', segments: kinds.map(kind => ({ kind, woodCost: policy.costPolicy?.[kind]?.wood ?? defaultFenceWoodCosts[kind], ...policy.segmentBounds?.[kind] })),
      totalBounds: policy.segmentBounds?.total, fixedWood: Math.max(0, policy.costPolicy?.fixedWood ?? 0),
      freeFences: previewMode === 'base' ? 0 : selectedFenceSupplyCount(builder, actionContext) + fenceCostDiscountCount(actionContext),
      borrowed: isBorrowedFenceSourcePolicy(policy.sourcePolicy), paymentBudget: policy.paymentBudget }
  },
  projectInteractionRequest: ({ afterAnytime, ...context }, request) => {
    const farmPayload = context.actionContext?.farmPayload
    if (!afterAnytime || request.kind !== 'choice' || !farmPayload) return { request }
    const plan = planFence(context, readFencePayload(farmPayload), readFenceActionPolicy(context.actionContext))
    if (!plan?.validated.ok) return { request: { ...request, options: refreshChoiceOptions(request.options, []) } }
    const { payer, cost, sources } = fencePayment(plan, plan.validated)
    return {
      request: PaymentSolver.refreshCostPaymentChoice(request, payer, cost, 'pay:fence', {
        costType: 'fencing', state: context.state, extraSourcesForSolution: () => sources,
      }),
    }
  },
  execute: (context): ActionExecutionResult => {
    const { state, sourceCard, actionContext } = context
    const roles = resolveBuildPlayers(context)
    if (!roles) return { type: 'fail', errorKey: 'log.fencingFail', recoverable: true }
    const { builder, farmOwner } = roles
    const idx = state.players.indexOf(farmOwner)
    const policy = readFenceActionPolicy(actionContext)
    if (
      isThroughTheSeasonsSeason(state, 'spring') &&
      !sourceCard &&
      !hasCanStartPolicy(policy) &&
      !canStartFencing(context.actionHooks, state, builder, actionContext, context)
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
        ...(farmOwner.id !== builder.id ? { farmOwnerPlayerId: farmOwner.id } : {}),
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
      if (!plan) return { type: 'fail', errorKey: 'log.fencingFail', recoverable: true }
      if (!plan.validated.ok) {
        return { type: 'fail', errorKey: plan.validated.error?.code ?? 'log.fencingFail', recoverable: true }
      }
      const { payer, cost, sources } = fencePayment(plan, plan.validated)
      if (!canAffordFencePayment(payer, cost, ctx.state)) {
        return { type: 'fail', errorKey: 'NOT_ENOUGH_WOOD', recoverable: true }
      }
      const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
        payer,
        cost,
        'pay:fence',
        undefined,
        { type: 'fail', errorKey: 'log.fencingFail', recoverable: true },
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
      if (payment.type === 'fail') {
        return { type: 'fail', errorKey: 'log.fencingFail', recoverable: true }
      }
      return finalizeFence(ctx, selection, undefined, policy)
    }

    return { type: 'fail', errorKey: 'log.fencingFail', recoverable: true }
  },
}
