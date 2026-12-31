import type {
  ActionDefinition,
  ActionExecutionResult,
  CardCostCandidateMetadata,
  CardProvidedPaymentResourceProvider,
  ComplexCost,
  CostModifierType,
  GameState,
  PaymentResourceKey,
  PaymentResourceMap,
  PlayerState,
  Resource,
} from '../../contract/types'
import type { CardPayment, EventSink, PaymentPurpose, ResourcePaidEvent } from '../../contract/events'
import { addCardResourcePaid, recordCardCostAttribution } from '../../cards/helpers/card-state'
import { PaymentSolver } from '../payment'
import type { PaymentCtx, PaymentExecuteError, PaymentReceipt } from '../payment'
import { returnCardToBoard } from '../../cards/helpers/return-card'
import { isPaymentResourceKey } from '../../contract/resource-keys'
import type { SeasonalAdjustment } from '../../contract/seasonal-adjustments'

export type PayParams = {
  cost: PaymentResourceMap | ComplexCost
  costType?: CostModifierType
  optionPrefix?: string
  paymentChoice?: string
  paymentId?: string
  sourceActionId?: string
  includeReturnedCard?: boolean
  playedCards?: string[]
  reserveResources?: Partial<Resource>
  candidateMetadataByFeeIndex?: Record<number, CardCostCandidateMetadata>
  seasonalAdjustments?: SeasonalAdjustment[]
  trackSourceCardPaymentStats?: boolean
}

const PAY_PARAM_KEYS = new Set([
  'cost',
  'costType',
  'optionPrefix',
  'paymentChoice',
  'paymentId',
  'sourceActionId',
  'includeReturnedCard',
  'playedCards',
  'reserveResources',
  'candidateMetadataByFeeIndex',
  'seasonalAdjustments',
  'trackSourceCardPaymentStats',
])

const looksLikeFlatResource = (
  raw: Record<string, unknown> | undefined,
): boolean => {
  if (!raw) return false
  const keys = Object.keys(raw)
  if (keys.length === 0) return false
  if (keys.some((k) => PAY_PARAM_KEYS.has(k))) return false
  return keys.every((k) => isPaymentResourceKey(k))
}

const COST_MODIFIER_TYPES: readonly CostModifierType[] = ['construct', 'renovation', 'occupation', 'fencing', 'stables', 'plow', 'major-improvement', 'minor-improvement']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFlatResourceMap = (value: Record<string, unknown>): value is PaymentResourceMap =>
  Object.entries(value).every(([key, amount]) => isPaymentResourceKey(key) && typeof amount === 'number')

const parsePayCost = (value: unknown): PaymentResourceMap | ComplexCost | undefined => {
  if (!isRecord(value)) return undefined
  if (PaymentSolver.isComplexCost(value)) return value
  return isFlatResourceMap(value) ? value : undefined
}

const optionalString = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined
const optionalBoolean = (value: unknown): boolean | undefined => typeof value === 'boolean' ? value : undefined

const parsePayParams = (raw: Record<string, unknown>): PayParams | undefined => {
  const cost = parsePayCost(raw.cost)
  if (!cost) return undefined
  const costType = COST_MODIFIER_TYPES.find((type) => type === raw.costType)
  const playedCards = Array.isArray(raw.playedCards) && raw.playedCards.every((id) => typeof id === 'string') ? raw.playedCards : undefined
  const reserveResources = isRecord(raw.reserveResources) && isFlatResourceMap(raw.reserveResources) ? raw.reserveResources : undefined
  const candidateMetadataByFeeIndex = isRecord(raw.candidateMetadataByFeeIndex)
    ? raw.candidateMetadataByFeeIndex as Record<number, CardCostCandidateMetadata>
    : undefined
  const seasonalAdjustments = Array.isArray(raw.seasonalAdjustments) ? raw.seasonalAdjustments as SeasonalAdjustment[] : undefined
  return {
    cost,
    costType,
    optionPrefix: optionalString(raw.optionPrefix),
    paymentChoice: optionalString(raw.paymentChoice),
    paymentId: optionalString(raw.paymentId),
    sourceActionId: optionalString(raw.sourceActionId),
    includeReturnedCard: optionalBoolean(raw.includeReturnedCard),
    playedCards,
    reserveResources,
    candidateMetadataByFeeIndex,
    seasonalAdjustments,
    trackSourceCardPaymentStats: optionalBoolean(raw.trackSourceCardPaymentStats),
  }
}

const normalizePayParams = (
  raw: Record<string, unknown> | undefined,
): PayParams | undefined => {
  if (!raw) return undefined
  if ('cost' in raw) return parsePayParams(raw)
  const cost = looksLikeFlatResource(raw) ? parsePayCost(raw) : undefined
  return cost ? { cost } : undefined
}

const positiveResources = (resources: PaymentResourceMap): PaymentResourceMap => {
  const out: PaymentResourceMap = {}
  Object.entries(resources).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    out[key as PaymentResourceKey] = value
  })
  return out
}

type PaymentSources = NonNullable<ResourcePaidEvent['paymentSources']>

export const buildPaymentSources = (
  player: PlayerState,
  resources: PaymentResourceMap,
  providers: CardProvidedPaymentResourceProvider[] | undefined,
): PaymentSources => {
  const remaining = positiveResources(resources)
  const sources: PaymentSources = []

  for (const provider of providers ?? []) {
    const amount = remaining[provider.key] ?? 0
    if (amount <= 0) continue
    delete remaining[provider.key]
    const source = provider.consume
    sources.push({
      from: source.type === 'actionSpace'
        ? { kind: 'actionSpace', spaceId: source.spaceId }
        : { kind: 'card', playerId: source.playerId, cardId: source.cardId },
      resources: { [source.resource]: amount },
    })
  }

  if (Object.keys(remaining).length > 0) {
    sources.unshift({ from: { kind: 'player', playerId: player.id }, resources: remaining })
  }
  return sources
}

const splitSourceIds = (csv: string | undefined): string[] =>
  csv ? csv.split(',').map((s) => s.trim()).filter(Boolean) : []

const paymentPurpose = (
  costType: CostModifierType | undefined,
): PaymentPurpose => costType ?? 'cardEffect'

const shouldTrackSourceCardPaymentStats = (p: PayParams): boolean =>
  p.trackSourceCardPaymentStats ?? p.costType === undefined

const buildPaymentCtx = (
  p: PayParams,
  paymentChoice = p.paymentChoice,
  sourceCard?: string,
): PaymentCtx => ({
  ...((p.costType === 'minor-improvement' || p.costType === 'major-improvement') && sourceCard ? { sourceCard } : {}),
  actionId: 'pay',
  costType: p.costType ?? 'none',
  playedCards: p.playedCards,
  optionPrefix: p.optionPrefix ?? 'pay:generic',
  paymentChoice,
  includeReturnedCard: p.includeReturnedCard,
  reserveResources: p.reserveResources,
  candidateMetadataByFeeIndex: p.candidateMetadataByFeeIndex,
  seasonalAdjustments: p.seasonalAdjustments,
  paymentResourceProviders: PaymentSolver.isComplexCost(p.cost)
    ? p.cost.paymentResourceProviders
    : undefined,
})

export const applyFixedPaymentToProbe = (
  state: GameState, player: PlayerState, params: Record<string, unknown> | undefined,
): boolean => {
  const payment = normalizePayParams(params)
  if (!payment || payment.costType || PaymentSolver.isComplexCost(payment.cost)) return true
  return PaymentSolver.resolvePayment(state, state.players.indexOf(player), payment.cost, buildPaymentCtx(payment)).type === 'paid'
}

const emitPaidEvent = (
  eventSink: EventSink | undefined,
  paymentSources: PaymentSources,
  resources: PaymentResourceMap,
  costType: CostModifierType | undefined,
  sourceCard: string | undefined,
  sourceActionId: string | undefined,
  provenance: {
    paymentId?: string
    bonusUsed?: string
    bonusChoiceIndex?: Record<string, number>
    returnedCardId?: string
    candidateSources?: readonly string[]
    seasonalAdjustments?: SeasonalAdjustment[]
  } = {},
): CardPayment => {
  const paid = positiveResources(resources)
  const seasonalAdjustments = provenance.seasonalAdjustments?.filter(adjustment =>
    Object.values(adjustment.resources).some(amount => amount !== 0),
  )
  const bonusSources = [...new Set([
    ...splitSourceIds(provenance.bonusUsed),
    ...(provenance.candidateSources ?? []),
  ])]
  const summary: CardPayment = { resources: paid,
    ...(bonusSources.length ? { bonusSources } : {}),
    ...(provenance.returnedCardId ? { returnedCardId: provenance.returnedCardId } : {}),
    ...(seasonalAdjustments?.length ? { seasonalAdjustments } : {}),
  }
  if (
    Object.keys(paid).length === 0 &&
    bonusSources.length === 0 &&
    !seasonalAdjustments?.length &&
    !provenance.bonusChoiceIndex &&
    !provenance.returnedCardId
  ) return summary
  const paymentId = provenance.paymentId ?? crypto.randomUUID()
  eventSink?.emit<'resource.paid'>({
    type: 'resource.paid',
    paymentId,
    ...(sourceActionId ? { sourceActionId } : {}),
    resources: paid,
    to: { kind: 'supply' },
    paymentFor: paymentPurpose(costType),
    paymentSources,
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    ...(bonusSources.length > 0 ? { bonusSources } : {}),
    ...(provenance.bonusChoiceIndex ? { bonusChoiceIndex: provenance.bonusChoiceIndex } : {}),
    ...(provenance.returnedCardId ? { returnedCardId: provenance.returnedCardId } : {}),
    ...(seasonalAdjustments?.length ? { seasonalAdjustments } : {}),
  })
  return { ...summary, paymentId }
}

const buildSelectedResult = (
  receipt: PaymentReceipt,
  sourceCard: string | undefined,
  costType: CostModifierType | undefined,
  player: import('../../contract/types').PlayerState,
  state: import('../../contract/types').GameState,
  eventSink?: EventSink,
  sourceActionId?: string,
  trackSourceCardPaymentStats = costType === undefined,
  paymentId?: string,
): ActionExecutionResult => {
  if (receipt.returnedCardId) {
    returnCardToBoard(player, receipt.returnedCardId, state)
  }
  const resourcesPaid = receipt.resourcesPaid
  const paymentSources = buildPaymentSources(player, resourcesPaid, receipt.paymentResourceProviders)
  if (sourceCard && trackSourceCardPaymentStats) {
    for (const source of paymentSources) addCardResourcePaid(player, sourceCard, source.resources)
  }
  const publicPayment = emitPaidEvent(eventSink, paymentSources, resourcesPaid, costType, sourceCard, sourceActionId, {
    paymentId,
    bonusUsed: receipt.bonusUsed,
    bonusChoiceIndex: receipt.bonusChoiceIndex,
    returnedCardId: receipt.returnedCardId,
    candidateSources: receipt.candidateSources,
    seasonalAdjustments: receipt.seasonalAdjustments,
  })
  recordCardCostAttribution(player, receipt.costAttribution)
  const extraData: Record<string, unknown> = {
    resourcesPaid,
    publicPayment,
    bonusUsed: receipt.bonusUsed
      ? receipt.bonusUsed.split(',').map((s: string) => s.trim()).filter(Boolean)
      : [],
  }
  if (receipt.bonusChoiceIndex) {
    extraData.bonusChoiceIndex = receipt.bonusChoiceIndex
  }
  if (receipt.returnedCardId) {
    extraData.returnedCardId = receipt.returnedCardId
  }
  if (receipt.feeIndex !== undefined) {
    extraData.feeIndex = receipt.feeIndex
  }
  if (receipt.originalFeeIndex !== undefined) {
    extraData.originalFeeIndex = receipt.originalFeeIndex
  }
  return {
    type: 'ok',
    resourcesPaid,
    extraData,
  }
}

const payFailure = (reason: PaymentExecuteError): ActionExecutionResult => (
  { type: 'fail', errorKey: 'log.payFail', recoverable: reason === 'invalid-choice' }
)

export const payAction: ActionDefinition = {
  id: 'pay',
  nameKey: 'actions.pay.name',
  descriptionKey: 'actions.pay.description',
  roundAvailable: 1,
  gainPerRound: {},
  skipChoiceWrap: true,
  canBeExecutedByPlayer: () => true,
  previewEffect: ({ state, player, params, sourceCard }) => {
    const payment = normalizePayParams(params)
    if (!payment) return undefined
    const previews = PaymentSolver.describeOptions(state, state.players.indexOf(player), payment.cost, buildPaymentCtx(payment, undefined, sourceCard))
    if (previews.length === 1) return previews[0]!.descriptionPreview ? { kind: 'rule', description: previews[0]!.descriptionPreview } : previews[0]!.effectPreview
    if (previews.length > 1) return { kind: 'rule', description: { kind: 'group', operator: 'xor', separator: ' / ', parts: previews.map(preview => preview.descriptionPreview ?? { kind: 'action', showLabel: false, labelKey: 'actions.pay.name', effectPreview: preview.effectPreview }) } }
    return PaymentSolver.isComplexCost(payment.cost) ? undefined : { kind: 'payment', resourcesPaid: payment.cost }
  },
  costPreview: {
    getBaseCost: ({ params }) => {
      const p = normalizePayParams(params)
      if (!p?.cost) return {}
      if (PaymentSolver.isComplexCost(p.cost)) return p.cost.fee ?? {}
      return p.cost
    },
    canExecute: ({ state, player, params }) => {
      const p = normalizePayParams(params)
      if (!p?.cost) return false
      const playerIndex = state.players.indexOf(player)
      if (playerIndex < 0) return false
      return PaymentSolver.hasPaymentOption(
        state,
        playerIndex,
        p.cost,
        buildPaymentCtx(p),
      )
    },
  },
  projectInteractionRequest: ({ state, player, params, sourceCard, afterAnytime }, request) => {
    const p = afterAnytime ? normalizePayParams(params) : undefined
    return {
      request: p
        ? PaymentSolver.refreshPayment(state, state.players.indexOf(player), p.cost, buildPaymentCtx(p, undefined, sourceCard), request)
        : request,
    }
  },
  execute: ({ player, params, sourceCard, state, eventSink }) => {
    const p = normalizePayParams(params)
    if (!p?.cost) return { type: 'fail', errorKey: 'log.payFail' }
    const playerIndex = state.players.indexOf(player)
    if (playerIndex < 0) return { type: 'fail', errorKey: 'log.payFail' }
    const resolved = PaymentSolver.resolvePayment(
      state,
      playerIndex,
      p.cost,
      buildPaymentCtx(p, undefined, sourceCard),
    )
    if (resolved.type === 'request') return resolved.request
    if (resolved.type === 'failed') return payFailure(resolved.reason)
    return buildSelectedResult(
      resolved.receipt,
      sourceCard,
      p.costType,
      player,
      state,
      eventSink,
      p.sourceActionId,
      shouldTrackSourceCardPaymentStats(p),
      p.paymentId,
    )
  },
  resolveChoice: ({ player, params, sourceCard, state, eventSink }, choice) => {
    const p = normalizePayParams(params)
    if (!p?.cost) return { type: 'fail', errorKey: 'log.payFail' }
    const optionPrefix = p.optionPrefix ?? 'pay:generic'
    const choiceLooksLikePayment =
      choice.startsWith(`${optionPrefix}:`) || /^\d+$/.test(choice)
    if (!PaymentSolver.isComplexCost(p.cost) && !p.costType) {
      return { type: 'ok' }
    }
    if (!PaymentSolver.isComplexCost(p.cost) && p.costType) {
      if (!choiceLooksLikePayment) {
        return { type: 'fail', errorKey: 'log.payFail' }
      }
      const playerIndex = state.players.indexOf(player)
      if (playerIndex < 0) return { type: 'fail', errorKey: 'log.payFail' }
      const resolved = PaymentSolver.resolvePayment(
        state,
        playerIndex,
        p.cost,
        buildPaymentCtx(p, choice, sourceCard),
      )
      if (resolved.type === 'request') return resolved.request
      if (resolved.type === 'failed') return payFailure(resolved.reason)
      return buildSelectedResult(
        resolved.receipt,
        sourceCard,
        p.costType,
        player,
        state,
        eventSink,
        p.sourceActionId,
        shouldTrackSourceCardPaymentStats(p),
        p.paymentId,
      )
    }
    if (!PaymentSolver.isComplexCost(p.cost)) {
      return { type: 'fail', errorKey: 'log.payFail' }
    }
    if (!choiceLooksLikePayment) {
      return { type: 'fail', errorKey: 'log.payFail' }
    }
    const playerIndex = state.players.indexOf(player)
    if (playerIndex < 0) return { type: 'fail', errorKey: 'log.payFail' }
    const resolved = PaymentSolver.resolvePayment(
      state,
      playerIndex,
      p.cost,
      buildPaymentCtx(p, choice, sourceCard),
    )
    if (resolved.type === 'request') return resolved.request
    if (resolved.type === 'failed') return payFailure(resolved.reason)
    return buildSelectedResult(
      resolved.receipt,
      sourceCard,
      p.costType,
      player,
      state,
      eventSink,
      p.sourceActionId,
      shouldTrackSourceCardPaymentStats(p),
      p.paymentId,
    )
  },
}
