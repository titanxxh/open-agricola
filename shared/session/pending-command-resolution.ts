import type {
  FarmTilePosition,
  GameState,
  InteractionRequest,
  PaymentResourceMap,
  PlayerState,
  Resource,
  ResourceBatchExchangePayload,
} from '../contract/types'
import type { CommitSelectionPayload } from '../contract/protocol/commit-selection'
import type { PendingEnvelope, PendingView } from '../engine/types'
import {
  isPendingChoiceValueAllowed,
  pendingEnvelopeChoices,
} from '../engine/pending-validation'
import { isProtectedActionCancel } from '../engine/protected-action-cancel'
import { validateSelectionEffect } from '../actions/helpers/selection-effect-registry'
import {
  buildFarmPositionSelectionRequest,
  validateFarmPositionSelection,
} from '../domain/farm-position-selection'
import { interactionSubmitChannel } from './interaction-command-policy'
import { validateOccupationHandSelection } from '../domain/occupation-hand-selection'

export type FeedSelection = {
  count: number
  sourceName?: string
  sourceId: string
  exchangeIndex: number
}

export type FeedSelections = FeedSelection[]

type Failure = { ok: false; error: string }

export type ResolveChoiceSubmissionPlan =
  | Failure
  | { ok: true; kind: 'confirm-next-player'; nextPlayerIndex: number }
  | { ok: true; kind: 'confirm-player-switch'; fromPlayerIndex: number; toPlayerIndex: number }
  | { ok: true; kind: 'feed'; selections: FeedSelections }
  | { ok: true; kind: 'heating'; selections: FeedSelections; fuelUsed: number; providerPayments: PaymentResourceMap }
  | { ok: true; kind: 'post-reap-anytime' }
  | { ok: true; kind: 'cook-reserve' }
  | { ok: true; kind: 'engine-choice' }

export type ResolveChoiceSubmissionInput = {
  envelope: PendingEnvelope
  view: PendingView
  pendingActionId?: string
  value: string
  payload?: Record<string, unknown> | unknown[]
  isFarmPrompt: boolean
  isSelectionPrompt: boolean
}

const feedSelectionsFromPayload = (
  payload: ResolveChoiceSubmissionInput['payload'],
): FeedSelections => {
  if (Array.isArray(payload)) return payload as FeedSelections
  if (payload && typeof payload === 'object' && Array.isArray((payload as { selections?: unknown }).selections)) {
    return (payload as { selections: FeedSelections }).selections
  }
  return []
}

const heatingPaymentFromPayload = (
  payload: ResolveChoiceSubmissionInput['payload'],
): { fuelUsed: number; providerPayments: PaymentResourceMap } => {
  const { fuelUsed, providerPayments } = payload && !Array.isArray(payload) ? payload : {}
  return {
    fuelUsed: typeof fuelUsed === 'number' ? fuelUsed : 0,
    providerPayments: providerPayments && typeof providerPayments === 'object' ? providerPayments as PaymentResourceMap : {},
  }
}

export const planResolveChoiceSubmission = (
  input: ResolveChoiceSubmissionInput,
): ResolveChoiceSubmissionPlan => {
  const { envelope, view, value, payload } = input
  const request = view.request
  if (request.kind === 'animal-reorg' && value === 'cook-reserve') {
    return { ok: true, kind: 'cook-reserve' }
  }
  const protectedDirectCancel = isProtectedActionCancel(input.pendingActionId, value)
  if (!protectedDirectCancel && !isPendingChoiceValueAllowed(envelope, value)) {
    const disabled = pendingEnvelopeChoices(envelope)
      .some((option) => option.value === value && option.disabled === true)
    if (disabled) {
      return { ok: false, error: 'choice disabled' }
    }
    return { ok: false, error: 'invalid choice value' }
  }
  if (request.kind === 'choice' && (input.isFarmPrompt || input.isSelectionPrompt)) {
    return { ok: false, error: 'use commitSelectionChoice for selection' }
  }

  const submitChannel = interactionSubmitChannel(request.kind)
  if (submitChannel === 'commitSelection') {
    if (request.kind === 'farm-select' || request.kind === 'selection') {
      return { ok: false, error: 'use commitSelectionChoice for selection' }
    }
    return { ok: false, error: `use commitSelectionChoice for ${request.kind}` }
  }
  if (submitChannel === 'none') {
    if (request.kind === 'card-draft') {
      return { ok: false, error: 'card-draft resolveChoice not supported' }
    }
    if (request.kind === 'engine-blocked') {
      return { ok: false, error: 'engine-blocked cannot resolve' }
    }
  }

  if (envelope.syntheticKind === 'post-reap-anytime') {
    return { ok: true, kind: 'post-reap-anytime' }
  }

  switch (request.kind) {
    case 'confirm-next-player':
      return { ok: true, kind: 'confirm-next-player', nextPlayerIndex: request.nextPlayerIndex }
    case 'confirm-player-switch':
      return {
        ok: true,
        kind: 'confirm-player-switch',
        fromPlayerIndex: request.fromPlayerIndex,
        toPlayerIndex: request.toPlayerIndex,
      }
    case 'feed':
      return { ok: true, kind: 'feed', selections: feedSelectionsFromPayload(payload) }
    case 'heating':
      return { ok: true, kind: 'heating', selections: feedSelectionsFromPayload(payload),
        ...heatingPaymentFromPayload(payload) }
    case 'animal-reorg':
    case 'choice':
    case 'select-trigger':
      return { ok: true, kind: 'engine-choice' }
    case 'farm-select':
    case 'selection':
    case 'resource-quantity-select':
    case 'resource-batch-exchange-select':
    case 'marketplace-select':
    case 'card-draft':
    case 'solo-hand-selection':
    case 'engine-blocked':
      return { ok: false, error: `unhandled interaction kind: ${request.kind}` }
    default: {
      const _exhaustive: never = request
      return { ok: false, error: `unhandled interaction kind: ${JSON.stringify(_exhaustive)}` }
    }
  }
}

export type CommitSelectionKind =
  | 'farm-select'
  | 'selection'
  | 'resource-quantity-select'
  | 'resource-batch-exchange-select'
  | 'marketplace-select'

export type CommitSelectionSubmissionPlan =
  | Failure
  | {
      ok: true
      effectiveKind: CommitSelectionKind
      isFarmSelection: boolean
      isGenericSelection: boolean
      isResourceQuantity: boolean
      isResourceBatchExchange: boolean
      isMarketplace: boolean
    }

export const effectiveCommitSelectionKind = (
  requestKind: InteractionRequest['kind'] | undefined,
  options: { isFarmPrompt: boolean; isSelectionPrompt: boolean },
): InteractionRequest['kind'] | undefined => {
  if (requestKind !== 'choice') return requestKind
  if (options.isFarmPrompt) return 'farm-select'
  if (options.isSelectionPrompt) return 'selection'
  return requestKind
}

export const planCommitSelectionSubmission = (input: {
  requestKind: InteractionRequest['kind'] | undefined
  isFarmPrompt: boolean
  isSelectionPrompt: boolean
  pendingPlayerIndex: number
  playerIndex: number
  payload: CommitSelectionPayload
}): CommitSelectionSubmissionPlan => {
  const effectiveKind = effectiveCommitSelectionKind(input.requestKind, {
    isFarmPrompt: input.isFarmPrompt,
    isSelectionPrompt: input.isSelectionPrompt,
  })
  const acceptsCommitSelection = effectiveKind
    ? interactionSubmitChannel(effectiveKind) === 'commitSelection'
    : false
  if (!acceptsCommitSelection || input.pendingPlayerIndex !== input.playerIndex) {
    return { ok: false, error: 'no pending selection/resource choice for this player' }
  }
  if (
    effectiveKind !== 'farm-select' &&
    effectiveKind !== 'selection' &&
    effectiveKind !== 'resource-quantity-select' &&
    effectiveKind !== 'resource-batch-exchange-select' &&
    effectiveKind !== 'marketplace-select'
  ) {
    return { ok: false, error: 'no pending selection/resource choice for this player' }
  }

  const isFarmSelection = effectiveKind === 'farm-select'
  const isGenericSelection = effectiveKind === 'selection'
  if (input.payload.cancel === true && (isFarmSelection || isGenericSelection)) {
    return { ok: false, error: 'action cancel is not allowed' }
  }
  return {
    ok: true,
    effectiveKind,
    isFarmSelection,
    isGenericSelection,
    isResourceQuantity: effectiveKind === 'resource-quantity-select',
    isResourceBatchExchange: effectiveKind === 'resource-batch-exchange-select',
    isMarketplace: effectiveKind === 'marketplace-select',
  }
}

export const validateResourceQuantityCommit = (input: {
  request: Extract<InteractionRequest, { kind: 'resource-quantity-select' }>
  resourceCounts?: Partial<Record<keyof Resource, number>>
}): Failure | { ok: true; counts: Partial<Record<keyof Resource, number>> } => {
  const counts = input.resourceCounts ?? {}
  let total = 0
  for (const [key, raw] of Object.entries(counts)) {
    const value = raw ?? 0
    if (!Object.hasOwn(input.request.availableByResource, key) && value !== 0) {
      return { ok: false, error: `resource-quantity.error.invalid-count-${key}` }
    }
  }
  for (const key of Object.keys(input.request.availableByResource) as (keyof Resource)[]) {
    const value = counts[key] ?? 0
    const max = input.request.availableByResource[key] ?? 0
    if (!Number.isInteger(value) || value < 0) {
      return { ok: false, error: `resource-quantity.error.invalid-count-${String(key)}` }
    }
    if (value > max) {
      return { ok: false, error: `resource-quantity.error.invalid-count-${String(key)}` }
    }
    total += value
  }
  if ((input.request.requireAtLeastOne ?? false) && total < 1) {
    return { ok: false, error: 'resource-quantity.error.must-pick-at-least-one' }
  }
  return { ok: true, counts }
}

export const validateResourceBatchExchangeCommit = (input: {
  request: Extract<InteractionRequest, { kind: 'resource-batch-exchange-select' }>
  resourceBatchExchange?: ResourceBatchExchangePayload
}): Failure | { ok: true; batch: ResourceBatchExchangePayload } => {
  const batch = input.resourceBatchExchange ?? { discard: {}, receive: {} }
  const discard = batch.discard ?? {}
  const receive = batch.receive ?? {}
  const allowedReceive = new Set(input.request.receiveResources)
  let discardTotal = 0
  let receiveTotal = 0
  for (const [key, raw] of Object.entries(discard)) {
    const resourceKey = key as keyof Resource
    const value = raw ?? 0
    if (!Number.isInteger(value) || value < 0) {
      return { ok: false, error: `resource-batch.error.invalid-discard-${key}` }
    }
    const max = input.request.discardAvailableByResource[resourceKey] ?? 0
    if (value > max) {
      return { ok: false, error: `resource-batch.error.invalid-discard-${key}` }
    }
    discardTotal += value
  }
  for (const [key, raw] of Object.entries(receive)) {
    const resourceKey = key as keyof Resource
    const value = raw ?? 0
    if (!allowedReceive.has(resourceKey) || !Number.isInteger(value) || value < 0) {
      return { ok: false, error: `resource-batch.error.invalid-receive-${key}` }
    }
    receiveTotal += value
  }
  if (discardTotal > input.request.maxTotal || receiveTotal > input.request.maxTotal) {
    return { ok: false, error: 'resource-batch.error.too-many' }
  }
  if (discardTotal !== receiveTotal) {
    return { ok: false, error: 'resource-batch.error.total-mismatch' }
  }
  if ((input.request.requireAtLeastOne ?? false) && discardTotal < 1) {
    return { ok: false, error: 'resource-batch.error.must-pick-at-least-one' }
  }
  return { ok: true, batch }
}

export const validateOccupationHandCommit = (input: {
  player: PlayerState
  cardIds: string[]
  minSelections: number
  maxSelections: number
}): Failure | { ok: true } => {
  return validateOccupationHandSelection({ cards: input.cardIds, hand: input.player.occupationHand,
    minSelections: input.minSelections, maxSelections: input.maxSelections })
}

export const validateFarmPositionCommit = (input: {
  state: GameState
  player: PlayerState
  positions: FarmTilePosition[]
  actionContext: Record<string, unknown> | undefined
  pendingSourceCard: string | undefined
  minSelections: number
  maxSelections: number
}): Failure | { ok: true; positionStrings: string[] } => {
  const request = buildFarmPositionSelectionRequest(input.player, input.actionContext)
  return validateFarmPositionSelection({
    request: {
      ...request,
      minSelections: input.minSelections,
      maxSelections: input.maxSelections,
    },
    positions: input.positions,
    validateEffect: (positionStrings) => {
      const selectionEffect = input.actionContext?.selectionEffect
      if (typeof selectionEffect !== 'string') return null
      return validateSelectionEffect(selectionEffect, {
        player: input.player,
        positions: positionStrings,
        cards: [],
        sourceCard: input.pendingSourceCard,
        state: input.state,
        actionContext: input.actionContext,
      }) ?? null
    },
  })
}
