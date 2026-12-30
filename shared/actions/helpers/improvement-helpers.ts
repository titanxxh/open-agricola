import { readTrueAction } from './card-choice'
import type { ActionHookRegistry } from '../hooks'
import type { ActionAvailabilityContext, ActionChoiceOption, ComplexCost, ExactCost, GameState, ImprovementPurchase, PaymentResourceMap, PlayerState, ResourceKey } from '../../contract/types'
import type { PaymentInfo } from '../../cards/card-effects'
import { createCardChoicePolicy } from '../../cards/card-listeners'
import { evaluateWithReservedResources } from '../../cards/helpers/reserved-resources'
import { getMinorImprovement } from '../../cards/registry-display'
import { CardPurchasePayment, PaymentSolver } from '../payment'
import type { CardPurchasePreview } from '../payment'
import { getMajorCard } from '../../cards/major'
import { meetsCardPrerequisites } from '../../cards/helpers/prerequisites'
import { isFireplaceIdentityCard, isMajorCardId } from '../../cards/helpers/card-type'
import type { ImprovementType } from '../effects/improvement'
import { requireActiveCardRegistry } from '../../cards/active-registry'
import {
  getAvailableMajorImprovementIds,
  isMajorImprovementAvailable,
  takeMajorImprovementFromSupply,
} from '../../cards/major/supply'

type ResolvedMinorImprovement = NonNullable<ReturnType<typeof getMinorImprovement>>
export type { ResolvedMinorImprovement }
type ResolvedCardCostWithMetadata = CardPurchasePreview

export const isMinorImprovementEligibleForAction = (
  improvement: ResolvedMinorImprovement | undefined,
  types?: readonly ImprovementType[],
  trueAction?: boolean,
): boolean => {
  if (!improvement) return false
  const grantedTypes = types ?? ['major', 'minor']
  return improvement.mustBePlayedViaMajorImprovementAction
    ? grantedTypes.includes('major') && trueAction !== false
    : grantedTypes.includes('minor')
}

export const canPlayMajor = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  allowedPurchases?: string[],
): boolean => {
  if (!isMajorImprovementAvailable(state, improvementId)) return false
  if (allowedPurchases && !allowedPurchases.includes(improvementId)) return false
  const improvement = getMajorCard(improvementId)
  return improvement === undefined || meetsCardPrerequisites(player, improvement, state.round, state)
}

export const canPlayMinor = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  types?: readonly ImprovementType[],
  allowedPurchases?: string[],
  trueAction?: boolean,
): boolean => {
  const improvement = getMinorImprovement(improvementId)
  if (!improvement) return false
  if (!player.minorHand.includes(improvement.id)) return false
  if (allowedPurchases && !allowedPurchases.includes(improvement.id)) return false
  if (!meetsCardPrerequisites(player, improvement, state.round, state)) return false
  if (!isMinorImprovementEligibleForAction(improvement, types, trueAction)) return false
  return true
}

export const listAvailableMajors = (state: GameState): string[] =>
  getAvailableMajorImprovementIds(state)

export const listMinorHand = (player: PlayerState): string[] => [...player.minorHand]

export const removeMajorFromPool = (state: GameState, improvementId: string): void => {
  takeMajorImprovementFromSupply(state, improvementId)
}

export const removeMinorFromHand = (player: PlayerState, improvementId: string): void => {
  player.minorHand = player.minorHand.filter((id) => id !== improvementId)
}

export const getFireplaceReturnPool = (player: PlayerState): string[] => [
  ...player.improvements.filter(isFireplaceIdentityCard),
  ...player.minorPlayed.filter(isFireplaceIdentityCard),
]

export const parseImprovementChoice = (choice: string): { kind: 'major' | 'minor' | null; id: string } => {
  if (choice.startsWith('major:')) {
    return { kind: 'major', id: choice.replace('major:', '') }
  }
  if (choice.startsWith('minor:')) {
    return { kind: 'minor', id: choice.replace('minor:', '') }
  }
  if (isMajorCardId(choice)) return { kind: 'major', id: choice }
  if (getMinorImprovement(choice)) return { kind: 'minor', id: choice }
  return { kind: null, id: choice }
}

export const offerMajorSupplyImprovement = (
  id: string,
  cardType: ImprovementPurchase['cardType'],
  sourceCard?: string,
): ActionChoiceOption & { improvementPurchase: ImprovementPurchase } => ({
  value: id,
  labelKey: `improvements.${id}.name`,
  improvementPurchase: { sourceKind: 'major', cardType },
  ...(sourceCard ? { sourceCard } : {}),
})

export const getMinorImprovementBaseCost = (
  improvementId: string,
) => {
  const improvement = getMinorImprovement(improvementId)
  if (!improvement) return null
  return { ...improvement.cost }
}

const readBaseCostCandidates = (
  cost: PaymentResourceMap | PaymentResourceMap[] | ComplexCost | null | undefined,
): PaymentResourceMap[] => {
  if (!cost) return []
  if (Array.isArray(cost)) return cost
  if (PaymentSolver.isComplexCost(cost)) {
    if (cost.fees && cost.fees.length > 0) return cost.fees
    return cost.fee ? [cost.fee] : []
  }
  return [cost]
}

export const getPrintedImprovementResourceCost = (
  improvementId: string,
  resource: ResourceKey,
): number => {
  const minor = getMinorImprovement(improvementId)
  const candidates = minor
    ? [
        ...readBaseCostCandidates(minor.cost),
        ...(minor.altCosts ?? []),
      ]
    : readBaseCostCandidates(getMajorCard(improvementId)?.cost)
  return Math.max(0, ...candidates.map((cost) => cost[resource] ?? 0))
}

export const getPrintedImprovementCostCandidates = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
): PaymentResourceMap[] => {
  const dynamicCost = requireActiveCardRegistry('getPrintedImprovementCostCandidates').getBaseCosts(improvementId)?.({
    state,
    player,
    cardId: improvementId,
    actionId: 'improvement',
  })
  if (dynamicCost != null) return readBaseCostCandidates(dynamicCost)

  const minor = getMinorImprovement(improvementId)
  return minor
    ? [
        ...readBaseCostCandidates(minor.cost),
        ...(minor.altCosts ?? []),
      ]
    : readBaseCostCandidates(getMajorCard(improvementId)?.cost)
}

export const getMinorImprovementEffectiveCost = (
  state: GameState,
  player: PlayerState,
  improvement: ResolvedMinorImprovement,
  actionCardId?: string,
) => {
  const getBaseCosts = requireActiveCardRegistry('getMinorImprovementEffectiveCost').getBaseCosts(improvement.id)
  const dynamicBaseCost = getBaseCosts?.({
    state,
    player,
    cardId: improvement.id,
    actionId: 'improvement',
    actionCardId,
  })
  if (Array.isArray(dynamicBaseCost)) {
    return { fees: dynamicBaseCost } as ComplexCost
  }
  if (dynamicBaseCost) {
    return dynamicBaseCost
  }
  if (improvement.altCosts && improvement.altCosts.length > 0) {
    return { fees: improvement.altCosts } as ComplexCost
  }
  return getMinorImprovementBaseCost(improvement.id) ?? improvement.cost ?? {}
}

export const getPositiveResourceLog = (
  resources?: PaymentResourceMap | null,
): PaymentResourceMap | undefined => {
  if (!resources) return undefined
  const positiveEntries = Object.entries(resources).filter(
    ([, amount]) => (amount ?? 0) > 0,
  )
  if (positiveEntries.length === 0) return undefined
  return Object.fromEntries(positiveEntries) as PaymentResourceMap
}

export const buildImprovementLogParams = (
  improvementId: string,
  costResources: NonNullable<PaymentInfo['resourcesPaid']>,
  options?: {
    returnedCards?: string[]
    bonusSources?: string[]
  },
) => {
  const params: Record<string, unknown> = {
    improvements: improvementId,
    costResources: getPositiveResourceLog(costResources) ?? {},
  }
  if (options?.returnedCards && options.returnedCards.length > 0) {
    params.returnedCards = options.returnedCards
  }
  if (options?.bonusSources && options.bonusSources.length > 0) {
    params.bonusSources = [...options.bonusSources]
  }
  return params
}

export const readActionBonusSources = (player: PlayerState): string[] | undefined => {
  const sources = player._activeActionBonusSources
  if (!sources || sources.length === 0) return undefined
  return [...sources]
}

type ImprovementLogKind = 'major' | 'minor'

export const buildImprovementImmediateLogs = (
  kind: ImprovementLogKind,
  improvementId: string,
  costResources: NonNullable<PaymentInfo['resourcesPaid']>,
  options?: {
    returnedCards?: string[]
    bonusSources?: string[]
  },
) => [
  {
    key: kind === 'major' ? 'log.playImprovement' : 'log.playMinorImprovement',
    params: buildImprovementLogParams(improvementId, costResources, options),
  },
]

const attachRequiredReturnCards = (
  cost: PaymentResourceMap | ComplexCost | null,
  returnCards?: string[],
) => {
  if (!cost || !returnCards || returnCards.length === 0) {
    return cost
  }
  if (PaymentSolver.isComplexCost(cost)) {
    return {
      ...cost,
      cards: {
        type: 'Major',
        list: returnCards,
        required: true,
      },
    } as ComplexCost
  }
  return {
    fee: cost,
    cards: {
      type: 'Major',
      list: returnCards,
      required: true,
    },
  } as ComplexCost
}

export const getMajorImprovementPreviewCost = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
) => {
  return CardPurchasePayment.resolvePreviewCostByProvider(
    state,
    player,
    'improvement',
    improvementId,
    () => getMajorCard(improvementId)?.cost ?? null,
    actionCardId,
    actionHooks,
  )?.cost ?? null
}

export const getMajorImprovementPreviewCostDetailed = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId?: string,
  exactCost?: ExactCost,
  actionHooks?: ActionHookRegistry,
): ResolvedCardCostWithMetadata | null => {
  return CardPurchasePayment.resolvePreviewCostByProvider(
    state,
    player,
    'improvement',
    improvementId,
    () => exactImprovementCost(getMajorCard(improvementId)?.cost ?? null, exactCost),
    actionCardId,
    actionHooks,
  )
}

const exactImprovementCost = (cost: PaymentResourceMap | ComplexCost | null, exactCost?: ExactCost): PaymentResourceMap | ComplexCost | null => {
  if (!cost || !exactCost) return cost
  const fee = PaymentSolver.resolveExactUnitCost(exactCost, 1)
  if (!fee) return null
  if (!PaymentSolver.isComplexCost(cost)) return fee
  return { ...cost, fee: undefined, unitFee: undefined, fees: (cost.fees ?? [cost.fee ?? {}]).map(() => ({ ...fee })) }
}

export const getMinorImprovementPreviewCost = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId?: string,
  actionHooks?: ActionHookRegistry,
) => {
  const improvement = getMinorImprovement(improvementId)
  if (!improvement) return null
  const previewCost = CardPurchasePayment.resolvePreviewCostByProvider(
    state,
    player,
    'improvement',
    improvementId,
    () => getMinorImprovementEffectiveCost(state, player, improvement, actionCardId),
    actionCardId,
    actionHooks,
  )
  return attachRequiredReturnCards(previewCost?.cost ?? null, improvement.returnCards)
}

export const getMinorImprovementPreviewCostDetailed = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId?: string,
  exactCost?: ExactCost,
  actionHooks?: ActionHookRegistry,
): ResolvedCardCostWithMetadata | null => {
  const improvement = getMinorImprovement(improvementId)
  if (!improvement) return null
  const previewCost = CardPurchasePayment.resolvePreviewCostByProvider(
    state,
    player,
    'improvement',
    improvementId,
    () => exactImprovementCost(getMinorImprovementEffectiveCost(state, player, improvement, actionCardId), exactCost),
    actionCardId,
    actionHooks,
  )
  if (!previewCost) return null
  return {
    ...previewCost,
    cost: attachRequiredReturnCards(previewCost.cost, improvement.returnCards) ?? {},
  }
}

const requireReturnPayment = (cost: PaymentResourceMap | ComplexCost): ComplexCost | null =>
  PaymentSolver.isComplexCost(cost) && cost.cards?.list.length
    ? { ...cost, returnInstead: undefined, cards: { ...cost.cards, required: true } }
    : null

export const constrainedImprovementPreview = (
  state: GameState,
  player: PlayerState,
  kind: 'major' | 'minor',
  cardId: string,
  actionCardId?: string,
  minimumResourcesPaid?: PaymentResourceMap,
  exactCost?: ExactCost,
  actionHooks?: ActionHookRegistry,
  returnOnly = false,
): CardPurchasePreview | null => {
  const preview = kind === 'major'
    ? getMajorImprovementPreviewCostDetailed(state, player, cardId, actionCardId, exactCost, actionHooks)
    : getMinorImprovementPreviewCostDetailed(state, player, cardId, actionCardId, exactCost, actionHooks)
  if (!preview) return null
  const cost = returnOnly ? requireReturnPayment(preview.cost) : preview.cost
  if (!cost) return null
  if (!minimumResourcesPaid) return { ...preview, cost }
  return {
    ...preview,
    cost: {
      ...(PaymentSolver.isComplexCost(cost) ? cost : { fee: cost }),
      minimumResourcesPaid,
    },
  }
}

export const purchaseActionCardId = ({ actionContext, sourceCard, space }: Pick<ActionAvailabilityContext, 'sourceCard' | 'space' | 'actionContext'>): string =>
  typeof actionContext?.purchaseActionCardId === 'string'
    ? actionContext.purchaseActionCardId
    : sourceCard ?? space?.id ?? 'improvement'

export const improvementExactCost = (context: Pick<ActionAvailabilityContext, 'params' | 'actionContext'>) =>
  PaymentSolver.readExactCost(context.params) ?? PaymentSolver.readExactCost(context.actionContext)

export const improvementReturnOnly = (context: Pick<ActionAvailabilityContext, 'params'>, cardId: string): boolean => {
  const ids = (context.params as { returnOnlyPurchases?: unknown } | undefined)?.returnOnlyPurchases
  return Array.isArray(ids) && ids.includes(cardId)
}

export const createImprovementChoiceQuery = (context: ActionAvailabilityContext) => {
  const { state, player, actionHooks, actionContext, sourceCard, space, params } = context
  const actionCardId = purchaseActionCardId(context)
  const policyFor = createCardChoicePolicy({
    state, player, actionHooks, space, params, sourceCard, actionId: 'improvement', actionCardId,
    actionContext: readTrueAction(params, actionContext) === false ? { ...actionContext, trueAction: false } : actionContext,
  })
  const canBuy = (kind: ImprovementPurchase['sourceKind'], id: string): boolean => {
    const policy = policyFor(id)
    if (!policy.doable) return false
    const preview = constrainedImprovementPreview(
      state, player, kind, id, actionCardId, actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined,
      improvementExactCost(context), actionHooks, improvementReturnOnly(context, id),
    )
    if (!preview) return false
    const canPay = (payState: GameState, payer: PlayerState) => CardPurchasePayment.hasPaymentOption({
      state: payState, player: payer, playerIndex: payState.players.indexOf(payer), kind, cardId: id, preview,
    })
    return policy.reserveResources
      ? evaluateWithReservedResources(state, player, policy.reserveResources, canPay)
      : canPay(state, player)
  }
  return {
    policyFor,
    canBuy,
    canBuyFromMajorSupply: (id: string, allowed?: string[]) => canPlayMajor(state, player, id, allowed) && canBuy('major', id),
    canBuyFromMinorHand: (id: string, types?: readonly ImprovementType[], allowed?: string[], trueAction?: boolean) =>
      canPlayMinor(state, player, id, types, allowed, trueAction) && canBuy('minor', id),
  }
}

export const isMajorImprovementPlayable = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId = 'improvement',
  allowedPurchases?: string[],
  actionHooks?: ActionHookRegistry,
) => {
  return createImprovementChoiceQuery({ state, player, sourceCard: actionCardId, actionHooks })
    .canBuyFromMajorSupply(improvementId, allowedPurchases)
}

export const isMinorImprovementPlayable = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId = 'improvement',
  allowedPurchases?: string[],
  types?: readonly ImprovementType[],
  trueAction?: boolean,
  actionHooks?: ActionHookRegistry,
) => {
  return createImprovementChoiceQuery({ state, player, sourceCard: actionCardId, actionHooks, actionContext: { types, trueAction } })
    .canBuyFromMinorHand(improvementId, types, allowedPurchases, trueAction)
}
