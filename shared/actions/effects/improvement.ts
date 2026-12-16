import type { ActionHookRegistry } from '../hooks'
import type { ActionAvailabilityContext, ActionDefinition, ActionExecutionContext, ActionExecutionResult, ActionChoiceOption, ChoiceEffectPreview, ExactCost, GameState, InternalActionChild, InternalActionChildren, PaymentResourceMap, PlayerState } from '../../contract/types'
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
  canBuyImprovementChoice,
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
type ImprovementCommitData = {
  improvementId: string
  kind: 'major' | 'minor'
  buildAsMinor?: true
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

const readImprovementCommitData = (
  result: Extract<ActionExecutionResult, { type: 'ok' }>,
): ImprovementCommitData | null => {
  const raw = result.extraData?.improvementCommit
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  if (typeof data.improvementId !== 'string') return null
  if (data.kind !== 'major' && data.kind !== 'minor') return null
  return {
    improvementId: data.improvementId,
    kind: data.kind,
    buildAsMinor: data.buildAsMinor === true ? true : undefined,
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
    kind: 'major',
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
    kind: 'minor',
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

const isAllowedPurchase = (allowed: readonly string[] | undefined, choice: string): boolean =>
  !allowed || allowed.includes(parseImprovementChoice(choice).id)

const buildImprovementInternalChildren = (
  state: GameState,
  player: PlayerState,
  choice: string,
  actionCardId: string,
  trueAction?: boolean,
  sourceCard?: string,
  minimumResourcesPaid?: PaymentResourceMap,
  exactCost?: ExactCost,
  purchaseActionCardId = actionCardId,
  actionHooks?: ActionHookRegistry,
  buildAsMinor?: true,
): InternalActionChildren | null => {
  const parsed = parseImprovementChoice(choice)
  let kind: 'major' | 'minor'
  let id: string
  if (parsed.kind === 'major') {
    kind = 'major'
    id = parsed.id
  } else if (parsed.kind === 'minor') {
    kind = 'minor'
    id = parsed.id
  } else {
    if (isMajorCardId(parsed.id)) {
      kind = 'major'
      id = parsed.id
    } else if (getMinorImprovement(parsed.id)) {
      kind = 'minor'
      id = parsed.id
    } else {
      return null
    }
  }
  const previewCost = constrainedImprovementPreview(state, player, kind, id, actionCardId, minimumResourcesPaid, exactCost, actionHooks)
  if (!previewCost) return null
  const costType = kind === 'major' ? 'major-improvement' : 'minor-improvement'
  const payParams: PayChildOptions = CardPurchasePayment.buildPayParams(player, kind, id, previewCost)
  const payActionContext: Record<string, unknown> = {
    costType,
    improvementKind: buildAsMinor ? 'minor' : kind,
  }
  const actionContext = privateHandChangeContext(sourceCard, kind, id, trueAction)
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

const improvementOptions = (context: ActionAvailabilityContext): ActionChoiceOption[] => {
  const { state, player, sourceCard, params, actionContext, actionHooks } = context
  const types = readImprovementTypes(context)
  const trueAction = readTrueAction(params, actionContext)
  const allowed = readAllowedPurchases(params)
  const majors = types.includes('major') ? majorCardDefinitions
    .filter(card => canPlayMajor(state, card.id, allowed))
    .map(card => ({ value: card.id, labelKey: `improvements.${card.id}.name` })) : []
  const minors = player.minorHand
    .filter(id => canPlayMinor(state, player, id, types, allowed, trueAction))
    .map(id => ({ value: id, labelKey: `minorImprovements.${id}.name` }))
  const options: ActionChoiceOption[] = [...majors, ...minors]
  if (!types.includes('minor')) return options
  const seen = new Set(options.map(option => option.value))
  const granted = collectComputeChoiceCandidates(
    state, player, 'improvement', { ...actionContext, types, ...(trueAction === false ? { trueAction } : {}) }, sourceCard, actionHooks,
  )
  const minorBuilds = new Set(granted.filter(option => option.buildAsMinor).map(option => parseImprovementChoice(option.value).id))
  for (const option of granted) {
    const { kind, id } = parseImprovementChoice(option.value)
    const value = kind === 'major' && !option.buildAsMinor && !types.includes('major') && minorBuilds.has(id)
      ? `major:${id}`
      : option.value
    if (seen.has(value) || !isAllowedPurchase(allowed, value)) continue
    if (kind === 'major' && !canPlayMajor(state, id, allowed)) continue
    if (kind === 'minor') {
      const minor = getMinorImprovement(id)
      if (!minor || !isMinorImprovementEligibleForAction(minor, types, trueAction)
        || !meetsCardPrerequisites(player, minor, state.round, state)) continue
    }
    if (!kind) continue
    seen.add(value)
    options.push({ ...option, value })
  }
  return options
}

const improvementCandidates = (context: ActionAvailabilityContext) => {
  const { canBuy } = createImprovementChoiceQuery(context)
  return improvementOptions(context).filter(option => canBuy(option.value))
}

const describeImprovementCandidates = (
  context: ActionExecutionContext,
  options: ActionChoiceOption[],
): ActionChoiceOption[] => {
  const { state, player, sourceCard, params, actionContext } = context
  const actionCardId = costActionCardId(context)
  const exactCost = improvementExactCost(context)
  const minorBuilds = new Set(options.filter(option => option.buildAsMinor).map(option => parseImprovementChoice(option.value).id))
  const twoTypes = new Set(options.filter(option => !option.buildAsMinor).map(option => parseImprovementChoice(option.value).id)
    .filter(id => minorBuilds.has(id)))
  return options.map(option => {
    const children = buildImprovementInternalChildren(state, player, option.value, actionCardId, readTrueAction(params, actionContext), sourceCard, actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined, exactCost, purchaseActionCardId(context), context?.actionHooks, option.buildAsMinor)
    const payment = children?.beforeHostListeners?.[0]
    const effectPreview = payment ? payAction.previewEffect?.({ ...context, params: payment.params, actionContext: payment.actionContext, sourceCard: payment.sourceCard }) : undefined
    const descriptionPreview: ActionChoiceOption['descriptionPreview'] = twoTypes.has(parseImprovementChoice(option.value).id)
      ? { kind: 'action', labelKey: option.buildAsMinor ? 'platform.minor' : 'ui.encyclopedia.types.major', effectPreview }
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
    return improvementOptions(query).some(option => !option.disabled && canBuy(option.value))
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
    const types = readImprovementTypes({ params, actionContext })
    const parsed = parseImprovementChoice(choice)
    if (parsed.kind === 'minor' && !isMinorImprovementEligibleForAction(
        getMinorImprovement(parsed.id), types, readTrueAction(params, actionContext),
      )) {
      return { type: 'fail', errorKey: 'log.improvementFail' }
    }
    const context = { state, player, actionHooks, sourceCard, space, params, actionContext }
    const option = improvementOptions(context).find(candidate => candidate.value === choice)
    if (!option || !canBuyImprovementChoice(context, choice)) {
      return { type: 'fail', errorKey: 'log.improvementFail', recoverable: true }
    }
    const buildAsMinor = parsed.kind === 'major' ? option.buildAsMinor : undefined
    const internalChildren = buildImprovementInternalChildren(
      state,
      player,
      choice,
      actionCardId,
      readTrueAction(params, actionContext),
      sourceCard,
      actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined,
      improvementExactCost({ params, actionContext }),
      purchaseActionCardId({ sourceCard, space, actionContext }), actionHooks, buildAsMinor,
    )
    if (!internalChildren) return { type: 'fail', errorKey: 'log.improvementFail' }
    const improvementId = parsed.kind === 'major' || parsed.kind === 'minor'
      ? parsed.id
      : choice
    const kind = parsed.kind === 'major' || parsed.kind === 'minor'
      ? parsed.kind
      : isMajorCardId(parsed.id) ? 'major' : 'minor'
    const actionContextForCommit = privateHandChangeContext(
      sourceCard,
      kind,
      improvementId,
      readTrueAction(params, actionContext),
    )
    return {
      type: 'ok',
      extraData: {
        improvementCommit: {
          improvementId,
          kind,
          ...(buildAsMinor ? { buildAsMinor } : {}),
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
      kind: data.kind,
      buildAsMinor: data.buildAsMinor,
      paymentInfo,
      actionContext: data.actionContext,
      emitPrivateEvent,
      eventSink,
      reportProtectedObservation,
    }) as Extract<ActionExecutionResult, { type: 'ok' }>
  },
}
