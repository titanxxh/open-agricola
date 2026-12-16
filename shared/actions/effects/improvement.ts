import type { ActionHookRegistry } from '../hooks'
import type { ActionAvailabilityContext, ActionDefinition, ActionExecutionContext, ActionExecutionResult, ActionChoiceOption, ChoiceEffectPreview, ExactCost, GameState, ImprovementPurchase, InternalActionChild, InternalActionChildren, PaymentResourceMap, PlayerState } from '../../contract/types'
import { payAction } from './pay'
import { MAX_DETAILED_CARD_CHOICES, readTrueAction } from '../helpers/card-choice'
import { getMinorImprovement } from '../../cards/registry-display'
import { CardPurchasePayment } from '../payment'
import type { CardPurchasePreview } from '../payment'
import { getMajorCard, majorCardDefinitions } from '../../cards/major'
import { meetsCardPrerequisites } from '../../cards/helpers/prerequisites'
import { collectComputeChoiceCandidates } from '../../cards/card-listeners'
import { isMajorCardId } from '../../cards/helpers/card-type'
import { isMajorImprovementAvailable } from '../../cards/major/supply'
import { buildInternalPayChild, paymentInfoFromPayResult, type PayChildOptions } from '../helpers/pay-child'
import {
  createImprovementChoiceQuery,
  improvementExactCost,
  constrainedImprovementPreview,
  costActionCardId,
  canPlayMajor,
  canPlayMinor,
  getMajorImprovementPreviewCostDetailed,
  getMinorImprovementPreviewCostDetailed,
  isMinorImprovementEligibleForAction,
  parseImprovementChoice,
} from '../helpers/improvement-helpers'
import {
  commitImprovementPurchaseLifecycle,
  finalizeDirectImprovementPurchaseLifecycle,
} from '../helpers/improvement-purchase-lifecycle'


export type ImprovementType = 'major' | 'minor'
const KNOWN_IMPROVEMENT_TYPES: readonly ImprovementType[] = ['major', 'minor']

export function readImprovementTypes(ctx?: {
  params?: unknown
  actionContext?: Record<string, unknown>
}): ImprovementType[] {
  const raw =
    (ctx?.params as { types?: unknown } | undefined)?.types ??
    (ctx?.actionContext?.types as unknown)
  if (!Array.isArray(raw)) return ['major', 'minor']
  const filtered = raw.filter(
    (v): v is ImprovementType =>
      typeof v === 'string' && (KNOWN_IMPROVEMENT_TYPES as readonly string[]).includes(v),
  )
  if (filtered.length === 0) return ['major', 'minor']
  return Array.from(new Set(filtered))
}

type ImprovementPlayMode = 'major' | 'minor' | 'any'
type ImprovementCandidate = ActionChoiceOption & { improvementPurchase: ImprovementPurchase }
type ImprovementCommitData = {
  improvementId: string
  purchase: ImprovementPurchase
  actionContext?: Record<string, unknown>
}

const resolveImprovementActionCardId = (_mode: ImprovementPlayMode) => 'improvement'

const privateHandChangeContext = (
  actionCardId: string | undefined,
  kind: 'major' | 'minor',
  improvementId: string,
  trueAction?: boolean,
): Record<string, unknown> | undefined => {
  const context = trueAction === false ? { trueAction: false } as Record<string, unknown> : undefined
  if (
    kind === 'minor'
    && actionCardId
    && actionCardId !== improvementId
    && actionCardId !== 'improvement'
  ) {
    return {
      ...(context ?? {}),
      privateHandChangeSourceCard: actionCardId,
    }
  }
  return context
}

const readCommittedPurchase = (commit: Record<string, unknown>): ImprovementPurchase | null => {
  if (commit.purchase && typeof commit.purchase === 'object') {
    const { sourceKind, cardType } = commit.purchase as Partial<ImprovementPurchase>
    if (sourceKind === 'major' && (cardType === 'major' || cardType === 'minor')) return { sourceKind, cardType }
    if (sourceKind === 'minor' && cardType === 'minor') return { sourceKind, cardType }
    return null
  }
  // A retained action can already be waiting for payment with its authorization committed.
  if (commit.kind === 'major') return { sourceKind: 'major', cardType: commit.buildAsMinor === true ? 'minor' : 'major' }
  if (commit.kind === 'minor') return { sourceKind: 'minor', cardType: 'minor' }
  return null
}

const readImprovementCommitData = (
  result: Extract<ActionExecutionResult, { type: 'ok' }>,
): ImprovementCommitData | null => {
  const raw = result.extraData?.improvementCommit
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  if (typeof data.improvementId !== 'string') return null
  const purchase = readCommittedPurchase(data)
  if (!purchase) return null
  return {
    improvementId: data.improvementId,
    purchase,
    actionContext: data.actionContext && typeof data.actionContext === 'object'
      ? data.actionContext as Record<string, unknown>
      : undefined,
  }
}

const buildImprovementPayChild = (
  payParams: PayChildOptions,
  payActionContext: Record<string, unknown>,
  sourceCard: string,
): InternalActionChild => {
  return buildInternalPayChild({
    ...payParams,
    sourceCard,
    actionContext: payActionContext,
  })
}

const resolveImprovementPayment = (
  state: GameState,
  playerIndex: number,
  player: PlayerState,
  kind: 'major' | 'minor',
  improvementId: string,
  preview: CardPurchasePreview,
  paymentChoice: string | undefined,
  failure: ActionExecutionResult,
):
  | ActionExecutionResult
  | ReturnType<typeof CardPurchasePayment.resolvePayment> => {
  return CardPurchasePayment.resolvePayment({
    state,
    playerIndex,
    player,
    kind,
    cardId: improvementId,
    preview,
    paymentChoice,
    failure,
  })
}

const playMajorImprovement = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId?: string,
  paymentChoice?: string,
  actionHooks?: ActionHookRegistry,
): ActionExecutionResult => {
  const improvement = getMajorCard(improvementId)
  if (!improvement) {
    return { type: 'fail', errorKey: 'log.improvementFail' }
  }
  if (!isMajorImprovementAvailable(state, improvement.id)) {
    return { type: 'fail', errorKey: 'log.improvementFail' }
  }

  const previewCost = getMajorImprovementPreviewCostDetailed(
    state,
    player,
    improvementId,
    actionCardId, undefined, actionHooks
  )
  const preview = previewCost ?? { cost: {} }
  const resolvedPayment = resolveImprovementPayment(
    state,
    state.players.indexOf(player),
    player,
    'major',
    improvementId,
    preview,
    paymentChoice,
    { type: 'fail', errorKey: 'log.improvementFail' },
  )
  if (resolvedPayment.type !== 'selected') {
    return resolvedPayment
  }
  const paymentInfo = resolvedPayment.paymentInfo
  return finalizeDirectImprovementPurchaseLifecycle({
    actionHooks,
    state,
    player,
    purchase: { sourceKind: 'major', cardType: 'major' },
    improvementId: improvement.id,
    paymentInfo,
  })
}

export const playMinorImprovement = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  actionCardId?: string,
  paymentChoice?: string,
  playContext: 'minorAction' | 'cardEffect' | 'setup' = 'minorAction',
  types?: readonly ImprovementType[],
  actionHooks?: ActionHookRegistry,
): ActionExecutionResult => {
  const improvement = getMinorImprovement(improvementId)
  if (!improvement) {
    return { type: 'fail', errorKey: 'log.minorImprovementFail' }
  }
  if (improvement.mustBePlayedViaMinorAction && playContext !== 'minorAction') {
    return { type: 'fail', errorKey: 'log.minorImprovementRequiresMinorAction' }
  }
  const effectiveTypes = types ?? (actionCardId === 'minor-improvement' ? (['minor'] as const) : undefined)
  if (!isMinorImprovementEligibleForAction(improvement, effectiveTypes, playContext === 'minorAction')) {
    return { type: 'fail', errorKey: 'log.minorImprovementFail' }
  }
  if (!player.minorHand.includes(improvement.id)) {
    return { type: 'fail', errorKey: 'log.minorImprovementFail' }
  }
  if (!meetsCardPrerequisites(player, improvement, state.round, state)) {
    return { type: 'fail', errorKey: 'log.minorImprovementFail' }
  }
  const previewCost = getMinorImprovementPreviewCostDetailed(
    state,
    player,
    improvementId,
    actionCardId, undefined, actionHooks
  )
  if (!previewCost) {
    return { type: 'fail', errorKey: 'log.minorImprovementFail' }
  }
  const resolvedPayment = resolveImprovementPayment(
    state,
    state.players.indexOf(player),
    player,
    'minor',
    improvementId,
    previewCost,
    paymentChoice,
    { type: 'fail', errorKey: 'log.minorImprovementFail' },
  )
  if (resolvedPayment.type !== 'selected') {
    return resolvedPayment
  }
  const paymentInfo = resolvedPayment.paymentInfo
  return finalizeDirectImprovementPurchaseLifecycle({
    actionHooks,
    state,
    player,
    purchase: { sourceKind: 'minor', cardType: 'minor' },
    improvementId: improvement.id,
    paymentInfo,
  })
}

export const playImprovement = (
  state: GameState,
  player: PlayerState,
  improvementId: string,
  mode: ImprovementPlayMode = 'major',
  paymentChoice?: string,
  sourceCard?: string,
  actionHooks?: ActionHookRegistry,
): ActionExecutionResult => {
  const payValue = paymentChoice?.startsWith('pay:') ? paymentChoice
    : improvementId.startsWith('pay:') ? improvementId
    : undefined
  if (payValue) {
    const parts = payValue.split(':')
    const actionCardId = sourceCard ?? resolveImprovementActionCardId(mode)
    if (parts[1] === 'minor') {
      const minorId = parts[2]
      const choiceIdx = parts[3]
      if (minorId && choiceIdx !== undefined) {
        return playMinorImprovement(state, player, minorId, actionCardId, choiceIdx, undefined, undefined, actionHooks)
      }
    }
    const targetId = parts[1]
    const choiceIdx = parts[2]
    if (targetId && choiceIdx !== undefined) {
      const parsed = parseImprovementChoice(targetId)
      if (parsed.kind === 'major') {
        return playMajorImprovement(state, player, parsed.id, actionCardId, choiceIdx, actionHooks)
      }
    }
  }

  const parsed = parseImprovementChoice(improvementId)
  const allowMajor = mode === 'major' || mode === 'any'
  const allowMinor = mode === 'minor' || mode === 'any'
  const effectiveActionCardId = sourceCard ?? resolveImprovementActionCardId(mode)

  if (parsed.kind === 'major') {
    if (!allowMajor) return { type: 'fail', errorKey: 'log.improvementFail' }
    return playMajorImprovement(state, player, parsed.id, effectiveActionCardId, undefined, actionHooks)
  }
  if (parsed.kind === 'minor') {
    if (!allowMinor) return { type: 'fail', errorKey: 'log.minorImprovementFail' }
    return playMinorImprovement(state, player, parsed.id, effectiveActionCardId, undefined, undefined, undefined, actionHooks)
  }

  const majorImprovement = allowMajor && isMajorCardId(parsed.id)
    ? getMajorCard(parsed.id)
    : undefined
  if (majorImprovement) {
    return playMajorImprovement(state, player, parsed.id, effectiveActionCardId, undefined, actionHooks)
  }
  if (allowMinor) {
    return playMinorImprovement(state, player, parsed.id, effectiveActionCardId, undefined, undefined, undefined, actionHooks)
  }
  return { type: 'fail', errorKey: 'log.improvementFail' }
}

const purchaseActionCardId = (context: Pick<ActionExecutionContext, 'sourceCard' | 'space' | 'actionContext'>): string =>
  typeof context.actionContext?.purchaseActionCardId === 'string'
    ? context.actionContext.purchaseActionCardId
    : context.sourceCard ?? context.space?.id ?? 'improvement'

export const readAllowedPurchases = (params: unknown): string[] | undefined => {
  const allowed = (params as { allowedPurchases?: unknown } | undefined)?.allowedPurchases
  return Array.isArray(allowed) ? allowed.filter((id): id is string => typeof id === 'string') : undefined
}

const buildImprovementInternalChildren = (
  state: GameState,
  player: PlayerState,
  id: string,
  { sourceKind, cardType }: ImprovementPurchase,
  actionCardId: string,
  trueAction?: boolean,
  sourceCard?: string,
  minimumResourcesPaid?: PaymentResourceMap,
  exactCost?: ExactCost,
  purchaseActionCardId = actionCardId,
  actionHooks?: ActionHookRegistry,
): InternalActionChildren | null => {
  const previewCost = constrainedImprovementPreview(state, player, sourceKind, id, actionCardId, minimumResourcesPaid, exactCost, actionHooks)
  if (!previewCost) return null
  const costType = sourceKind === 'major' ? 'major-improvement' : 'minor-improvement'
  const payParams: PayChildOptions = CardPurchasePayment.buildPayParams(player, sourceKind, id, previewCost)
  const payActionContext: Record<string, unknown> = {
    costType,
    improvementKind: cardType,
  }
  const actionContext = privateHandChangeContext(sourceCard, sourceKind, id, trueAction)
  if (actionContext) {
    Object.assign(payActionContext, actionContext)
  }
  return {
    beforeHostListeners: [
      buildImprovementPayChild(payParams, payActionContext, id),
    ],
    afterHostCommitListeners: [
      {
        actionId: 'activate-card-effect',
        sourceCard: id,
        params: { cardId: id, hook: 'onBuy', purchaseActionCardId },
        actionContext,
        paymentInfoFrom: 'payment',
      },
    ],
  }
}

const simultaneousPurchaseTypes = (options: ImprovementCandidate[]): Set<string> => {
  const majorIds = new Set<string>()
  const minorIds = new Set<string>()
  for (const option of options) {
    const { id } = parseImprovementChoice(option.value)
    const ids = option.improvementPurchase.cardType === 'major' ? majorIds : minorIds
    ids.add(id)
  }
  return new Set([...majorIds].filter(id => minorIds.has(id)))
}

const improvementOptions = (context: ActionAvailabilityContext): ImprovementCandidate[] => {
  const { state, player, sourceCard, params, actionContext, actionHooks } = context
  const types = readImprovementTypes(context)
  const trueAction = readTrueAction(params, actionContext)
  const allowed = readAllowedPurchases(params)
  const majors = types.includes('major') ? majorCardDefinitions
    .filter(card => canPlayMajor(state, card.id, allowed))
    .map((card): ImprovementCandidate => ({
      value: card.id,
      labelKey: `improvements.${card.id}.name`,
      improvementPurchase: { sourceKind: 'major', cardType: 'major' },
    })) : []
  const minors = player.minorHand
    .filter(id => canPlayMinor(state, player, id, types, allowed, trueAction))
    .map((id): ImprovementCandidate => ({
      value: id,
      labelKey: `minorImprovements.${id}.name`,
      improvementPurchase: { sourceKind: 'minor', cardType: 'minor' },
    }))
  const options = [...majors, ...minors]
  if (!types.includes('minor')) return options
  const nativeMajors = new Set(majors.map(option => option.value))
  const seen = new Set(minors.map(option => `minor:minor:${option.value}`))
  const granted = collectComputeChoiceCandidates(
    state, player, 'improvement', { ...actionContext, types, ...(trueAction === false ? { trueAction } : {}) }, sourceCard, actionHooks,
  )
  for (const option of granted) {
    const { kind, id } = parseImprovementChoice(option.value)
    if (!kind || (allowed && !allowed.includes(id))) continue
    const purchase: ImprovementPurchase = option.improvementPurchase ?? (kind === 'major'
      ? { sourceKind: 'major', cardType: option.buildAsMinor ? 'minor' : 'major' }
      : { sourceKind: 'minor', cardType: 'minor' })
    if (purchase.sourceKind !== kind) continue
    const key = `${purchase.sourceKind}:${purchase.cardType}:${id}`
    if (seen.has(key)) continue
    // A space that offers a native major purchase takes the ordinary supply route.
    if (kind === 'major' && (nativeMajors.has(id) || !canPlayMajor(state, id, allowed))) continue
    if (kind === 'minor') {
      const minor = getMinorImprovement(id)
      if (!minor || !isMinorImprovementEligibleForAction(minor, types, trueAction)
        || !meetsCardPrerequisites(player, minor, state.round, state)) continue
    }
    seen.add(key)
    options.push({ ...option, improvementPurchase: purchase })
  }
  const twoTypes = simultaneousPurchaseTypes(options)
  return options.map(option => {
    const { id } = parseImprovementChoice(option.value)
    if (!twoTypes.has(id)) return option
    // Keep the values understood by retained choice requests and supply-card shortcuts.
    return { ...option, value: option.improvementPurchase.cardType === 'major' ? `major:${id}` : id }
  })
}

const improvementCandidates = (context: ActionAvailabilityContext) => {
  const { canBuy } = createImprovementChoiceQuery(context)
  return improvementOptions(context).filter(option =>
    canBuy(option.improvementPurchase.sourceKind, parseImprovementChoice(option.value).id),
  )
}

const describeImprovementCandidates = (
  context: ActionExecutionContext,
  options: ImprovementCandidate[],
): ActionChoiceOption[] => {
  const { state, player, sourceCard, params, actionContext } = context
  const actionCardId = costActionCardId(context)
  const exactCost = improvementExactCost(context)
  const twoTypes = simultaneousPurchaseTypes(options)
  return options.map(option => {
    const { id } = parseImprovementChoice(option.value)
    const purchase = option.improvementPurchase
    const children = buildImprovementInternalChildren(state, player, id, purchase, actionCardId, readTrueAction(params, actionContext), sourceCard, actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined, exactCost, purchaseActionCardId(context), context.actionHooks)
    const payment = children?.beforeHostListeners?.[0]
    const effectPreview = payment ? payAction.previewEffect?.({ ...context, params: payment.params, actionContext: payment.actionContext, sourceCard: payment.sourceCard }) : undefined
    const descriptionPreview: ActionChoiceOption['descriptionPreview'] = twoTypes.has(id)
      ? { kind: 'action', labelKey: purchase.cardType === 'minor' ? 'platform.minor' : 'ui.encyclopedia.types.major', effectPreview }
      : undefined
    return { ...option, labelRole: 'identity', effectPreview, ...(descriptionPreview ? { descriptionPreview } : {}) } satisfies ActionChoiceOption
  })
}

const improvementChoiceOptions = (context: ActionExecutionContext): ActionChoiceOption[] =>
  describeImprovementCandidates(context, improvementCandidates(context))

export const improvementAction: ActionDefinition = {
  id: 'improvement',
  authoritativeChoiceOptions: true,
  nameKey: 'actions.improvement.name',
  descriptionKey: 'actions.improvement.description',
  previewEffect: context => {
    const types = readImprovementTypes(context)
    const allowedCards = readAllowedPurchases(context.params)
    const summary = { kind: 'cardSelection', types, allowedCards } satisfies ChoiceEffectPreview
    if (context.previewMode === 'base') return summary
    const candidates = improvementCandidates(context)
    if (candidates.length === 0 || candidates.length > MAX_DETAILED_CARD_CHOICES) return summary
    const options = describeImprovementCandidates(context, candidates)
    if (options.some(option => option.descriptionPreview)) return summary
    return { kind: 'rule', description: { kind: 'group', operator: 'xor', separator: ' / ', parts: options.map(option => ({ kind: 'action', labelKey: option.labelKey, labelParams: option.labelParams, effectPreview: option.effectPreview })) } }
  },
  roundAvailable: 1,
  gainPerRound: {},
  canBeOfferedByPlayer: (state, player, context) => {
    const query = { ...context, state, player, actionHooks: context?.actionHooks }
    const { policyFor } = createImprovementChoiceQuery(query)
    return improvementOptions(query).some(option => !option.disabled && policyFor(parseImprovementChoice(option.value).id).doable)
  },
  canBeExecutedByPlayer: (state, player, context) => {
    const query = { ...context, state, player, actionHooks: context?.actionHooks }
    const { canBuy } = createImprovementChoiceQuery(query)
    return improvementOptions(query).some(option =>
      !option.disabled && canBuy(option.improvementPurchase.sourceKind, parseImprovementChoice(option.value).id),
    )
  },
  execute: ({ state, player, space, sourceCard, params, actionContext, actionHooks }) => {
    const types = readImprovementTypes({ params, actionContext })
    const options = improvementChoiceOptions({ actionHooks, state, player, space, sourceCard, params, actionContext })
    if (options.length === 0) {
      return types.includes('major')
        ? { type: 'fail', errorKey: 'log.improvementFail' }
        : { type: 'ok' }
    }
    return {
      type: 'request',
      request: { kind: 'choice', options },
      promptKey: 'ui.interactionChooseImprovement',
    }
  },
  resolveChoice: ({ state, player, space, sourceCard, params, actionContext, actionHooks }, choice) => {
    const actionCardId = costActionCardId({ sourceCard, space })
    const context = { state, player, actionHooks, sourceCard, space, params, actionContext }
    const { id: improvementId } = parseImprovementChoice(choice)
    const option = improvementOptions(context).find(candidate => candidate.value === choice && !candidate.disabled)
    const purchase = option?.improvementPurchase
    if (!purchase || !createImprovementChoiceQuery(context).canBuy(purchase.sourceKind, improvementId)) {
      return { type: 'fail', errorKey: 'log.improvementFail', recoverable: true }
    }
    const internalChildren = buildImprovementInternalChildren(
      state,
      player,
      improvementId,
      purchase,
      actionCardId,
      readTrueAction(params, actionContext),
      sourceCard,
      actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined,
      improvementExactCost({ params, actionContext }),
      purchaseActionCardId({ sourceCard, space, actionContext }), actionHooks,
    )
    if (!internalChildren) return { type: 'fail', errorKey: 'log.improvementFail' }
    const actionContextForCommit = privateHandChangeContext(
      sourceCard,
      purchase.sourceKind,
      improvementId,
      readTrueAction(params, actionContext),
    )
    return {
      type: 'ok',
      extraData: {
        improvementCommit: {
          improvementId,
          purchase,
          ...(actionContextForCommit ? { actionContext: actionContextForCommit } : {}),
        },
      },
      internalChildren,
    }
  },
  completeInternalChildren: ({
    state,
    player,
    emitPrivateEvent,
    eventSink,
    reportProtectedObservation,
  }, result, internalResults) => {
    const data = readImprovementCommitData(result)
    if (!data) return result
    const paymentInfo = paymentInfoFromPayResult(internalResults.payment)
    if (!paymentInfo) return result
    return commitImprovementPurchaseLifecycle({
      state,
      player,
      improvementId: data.improvementId,
      purchase: data.purchase,
      paymentInfo,
      actionContext: data.actionContext,
      emitPrivateEvent,
      eventSink,
      reportProtectedObservation,
    }) as Extract<ActionExecutionResult, { type: 'ok' }>
  },
}
