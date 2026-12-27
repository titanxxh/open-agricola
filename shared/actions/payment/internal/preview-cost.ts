import type { ActionHookRegistry } from '../../hooks'

import type {
  ActionAvailabilityContext,
  Bonus,
  CardCostCandidate,
  CardCostCandidateMetadata,
  CardProvidedPaymentResourceProvider,
  ComplexCost,
  CostModifierType,
  GameState,
  PaymentResourceMap,
  PlayerState,
  Resource,
  ReturnInsteadOfCost,
  Trade,
} from '../../../contract/types'
import {
  buildCardListenerContext,
  executeCardListener,
  getMatchingListeners,
  invokeCardCostCandidateTransform,
  listenerOwnerOptions,
} from '../../../cards/card-listeners'
import { applyCostOverride, isComplexCost } from './affordability'
import { closeCandidates, type CandidateTransform } from './candidate-closure'
import {
  buildCandidateMetadataByFeeIndex,
  cardCostCandidateClosureKey,
  cardCostCandidatesEqual,
  dedupeCardCostCandidates,
  normalizeCardCostCandidates,
  dedupeEquivalentRowCandidates,
} from './card-cost-candidates'
import { canPayCost, computeAllBuyableCombinations } from './enumerate'
import { executePaymentSolution } from './execute'
import { buildCardCostListenerContext } from './hook-context'
import { canAffordTypedFlatCost, payTypedFlatCost } from './typed-flat'

export type ResolvedCardCostWithMetadata = {
  cost: PaymentResourceMap | ComplexCost
  candidateMetadataByFeeIndex?: Record<number, CardCostCandidateMetadata>
}

const withReturnInstead = (
  resolved: ResolvedCardCostWithMetadata,
  returnInstead: ReturnInsteadOfCost[],
): ResolvedCardCostWithMetadata => returnInstead.length === 0 ? resolved : {
  ...resolved,
  cost: { ...(isComplexCost(resolved.cost) ? resolved.cost : { fee: resolved.cost }), returnInstead },
}

export const resolveCardCostWithModifiersDetailed = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  baseCost: PaymentResourceMap | ComplexCost,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
): ResolvedCardCostWithMetadata => {
  const context = buildCardCostListenerContext(state, player, actionId, actionHooks)
  const matched = getMatchingListeners(context)
  const collectedBonuses: Bonus[] = []
  const collectedTrades: Trade[] = []
  const collectedPaymentResourceProviders: CardProvidedPaymentResourceProvider[] = []
  const returnInstead: ReturnInsteadOfCost[] = []
  const transforms: CandidateTransform<CardCostCandidate>[] = []
  let cost: PaymentResourceMap = isComplexCost(baseCost) ? {} : { ...baseCost }
  let candidates = normalizeCardCostCandidates(baseCost)
  let usedCandidatePipeline = false

  for (const entry of matched) {
    const listenerContext = {
      ...context,
      cardId,
      actionCardId,
    }
    if (entry.registration.deriveCardCostCandidate) {
      const builtContext = buildCardListenerContext(
        entry.registration,
        listenerContext,
        listenerOwnerOptions(entry),
      )
      transforms.push({
        source: entry.registration.id,
        mandatory: entry.registration.cardCostCandidateMandatory === true,
        apply: (candidate) => invokeCardCostCandidateTransform(entry.registration, builtContext, candidate),
      })
    }
    const result = executeCardListener(entry.registration, listenerContext, listenerOwnerOptions(entry))
    if (result?.costs && !isComplexCost(baseCost)) {
      cost = applyCostOverride(cost, result.costs)
      candidates = dedupeCardCostCandidates(
        candidates.map((candidate) => ({
          ...candidate,
          resources: applyCostOverride(candidate.resources, result.costs!),
        })),
      )
    }
    if (result?.bonuses) {
      collectedBonuses.push(...result.bonuses)
    }
    if (result?.returnInstead) returnInstead.push(result.returnInstead)
    if (result?.trades) {
      collectedTrades.push(...result.trades)
    }
    if (result?.paymentResourceProviders) {
      collectedPaymentResourceProviders.push(...result.paymentResourceProviders)
    }
  }

  if (transforms.length > 0) {
    const closed = dedupeEquivalentRowCandidates(dedupeCardCostCandidates(
      closeCandidates(candidates, transforms, { key: cardCostCandidateClosureKey }),
    ))
    if (!cardCostCandidatesEqual(candidates, closed)) {
      usedCandidatePipeline = true
    }
    candidates = closed
  }

  if (usedCandidatePipeline) {
    const complexCost: ComplexCost = {
      ...(isComplexCost(baseCost) ? baseCost : {}),
      fee: undefined,
      fees: candidates.map((candidate) => ({ ...candidate.resources })),
      feeIdentities: candidates.map((candidate) => candidate.originalFeeIndex),
    }
    if (collectedTrades.length > 0) {
      complexCost.trades = [
        ...(isComplexCost(baseCost) ? baseCost.trades ?? [] : []),
        ...collectedTrades,
      ]
    }
    if (collectedBonuses.length > 0) {
      complexCost.bonuses = [
        ...(isComplexCost(baseCost) ? baseCost.bonuses ?? [] : []),
        ...collectedBonuses,
      ]
    }
    if (collectedPaymentResourceProviders.length > 0) {
      complexCost.paymentResourceProviders = [
        ...(isComplexCost(baseCost) ? baseCost.paymentResourceProviders ?? [] : []),
        ...collectedPaymentResourceProviders,
      ]
    }
    return withReturnInstead({
      cost: complexCost,
      candidateMetadataByFeeIndex: buildCandidateMetadataByFeeIndex(candidates),
    }, returnInstead)
  }

  if (isComplexCost(baseCost)) {
    if (
      collectedBonuses.length === 0 &&
      collectedTrades.length === 0 &&
      collectedPaymentResourceProviders.length === 0
    ) {
      return withReturnInstead({ cost: baseCost }, returnInstead)
    }
    const merged: ComplexCost = { ...baseCost }
    if (collectedTrades.length > 0) {
      merged.trades = [...(baseCost.trades ?? []), ...collectedTrades]
    }
    if (collectedBonuses.length > 0) {
      merged.bonuses = [...(baseCost.bonuses ?? []), ...collectedBonuses]
    }
    if (collectedPaymentResourceProviders.length > 0) {
      merged.paymentResourceProviders = [
        ...(baseCost.paymentResourceProviders ?? []),
        ...collectedPaymentResourceProviders,
      ]
    }
    return withReturnInstead({ cost: merged }, returnInstead)
  }

  if (
    collectedBonuses.length > 0 ||
    collectedTrades.length > 0 ||
    collectedPaymentResourceProviders.length > 0
  ) {
    const complexCost: ComplexCost = {
      fee: cost,
    }
    if (collectedBonuses.length > 0) {
      complexCost.bonuses = collectedBonuses
    }
    if (collectedTrades.length > 0) {
      complexCost.trades = collectedTrades
    }
    if (collectedPaymentResourceProviders.length > 0) {
      complexCost.paymentResourceProviders = collectedPaymentResourceProviders
    }
    return withReturnInstead({ cost: complexCost }, returnInstead)
  }

  return withReturnInstead({ cost }, returnInstead)
}

export const resolveCardCostWithModifiers = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  baseCost: PaymentResourceMap | ComplexCost,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
): PaymentResourceMap | ComplexCost =>
  resolveCardCostWithModifiersDetailed(
    state,
    player,
    actionId,
    cardId,
    baseCost,
    actionCardId,
    actionHooks,
  ).cost

const resolveCardPreviewCost = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  baseCost: PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
): PaymentResourceMap | ComplexCost | null => {
  if (!baseCost) return null
  return resolveCardCostWithModifiers(
    state,
    player,
    actionId,
    cardId,
    baseCost,
    actionCardId,
    actionHooks,
  )
}

const resolveCardPreviewCostDetailed = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  baseCost: PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
): ResolvedCardCostWithMetadata | null => {
  if (!baseCost) return null
  return resolveCardCostWithModifiersDetailed(
    state,
    player,
    actionId,
    cardId,
    baseCost,
    actionCardId,
    actionHooks,
  )
}

export const resolveCardPreviewCostByProvider = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  getBaseCost: () => PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
) =>
  resolveCardPreviewCost(
    state,
    player,
    actionId,
    cardId,
    getBaseCost(),
    actionCardId,
    actionHooks,
  )

export const resolveCardPreviewCostDetailedByProvider = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  getBaseCost: () => PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
) =>
  resolveCardPreviewCostDetailed(
    state,
    player,
    actionId,
    cardId,
    getBaseCost(),
    actionCardId,
    actionHooks,
  )

const canAffordCardPreviewCost = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  baseCost: PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  costType?: CostModifierType,
  actionHooks?: ActionHookRegistry,
) =>
  (() => {
    const previewCost = resolveCardPreviewCost(
      state,
      player,
      actionId,
      cardId,
      baseCost,
      actionCardId,
      actionHooks,
    )
    if (!previewCost) return false
    if (!isComplexCost(previewCost)) {
      return canAffordTypedFlatCost(player, previewCost, costType, state)
    }
    return canPayCost(player, previewCost, costType, state)
  })()

export const canAffordCardPreviewCostByProvider = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  getBaseCost: () => PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  costType?: CostModifierType,
  actionHooks?: ActionHookRegistry,
) =>
  canAffordCardPreviewCost(
    state,
    player,
    actionId,
    cardId,
    getBaseCost(),
    actionCardId,
    costType,
    actionHooks,
  )

const payCardPreviewCost = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  baseCost: PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  costType?: CostModifierType,
  actionHooks?: ActionHookRegistry,
) => {
  const previewCost = resolveCardPreviewCost(
    state,
    player,
    actionId,
    cardId,
    baseCost,
    actionCardId,
    actionHooks,
  )
  if (previewCost === null) return false
  if (!isComplexCost(previewCost)) {
    return payTypedFlatCost(player, previewCost, costType, state)
  }
  const solution = computeAllBuyableCombinations(
    player,
    previewCost,
    undefined,
    costType,
    state,
  )[0]
  if (!solution) return false
  executePaymentSolution(player, solution, {
    costType,
    state,
    paymentResourceProviders: previewCost.paymentResourceProviders,
  })
  return true
}

export const payCardPreviewCostByProvider = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  cardId: string,
  getBaseCost: () => PaymentResourceMap | ComplexCost | null | undefined,
  actionCardId?: string,
  costType?: CostModifierType,
  actionHooks?: ActionHookRegistry,
) =>
  payCardPreviewCost(
    state,
    player,
    actionId,
    cardId,
    getBaseCost(),
    actionCardId,
    costType,
    actionHooks,
  )

export const resolveActionPreviewCost = (
  context: ActionAvailabilityContext,
  getBaseCost: (context: ActionAvailabilityContext) => Partial<Resource>,
  costOverride?: Partial<Resource>,
) => applyCostOverride(getBaseCost(context), costOverride)

export const canAffordActionPreviewCost = (
  context: ActionAvailabilityContext,
  getBaseCost: (context: ActionAvailabilityContext) => Partial<Resource>,
  costOverride?: Partial<Resource>,
) =>
  canAffordCost(
    context.player,
    resolveActionPreviewCost(context, getBaseCost, costOverride),
    context.state,
  )

export const canAffordCost = (
  player: PlayerState,
  cost: PaymentResourceMap | ComplexCost | undefined,
  state?: GameState,
) => {
  if (!cost) return true
  return canPayCost(player, cost, undefined, state)
}
