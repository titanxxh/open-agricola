import type { MoorActionContext } from '../moor/completion-types'
import { timedRuleSources, timedEventFlow } from './timed-rule-obligations'
import { getCardEffect } from './card-effects'
import type { ActionCostAttribution, ActionExecutionContext, ActionExecutionResult, ActionFlow, ActionSpace, Bonus, CardCostCandidate, CardProvidedPaymentResourceProvider, GameState, InteractionRequest, PlayerState, Resource, Trade } from '../contract/types'
import { requireActionHookRegistry, type ActionHookRegistry, type ActionHookContext, type ActionHookPhase, type ActionHookResult } from '../actions/hooks'
import { getCurrentSessionContext } from './session-card-context'
import { requireActiveCardRegistry } from './active-registry'
import { exchangeToTrade } from '../actions/helpers/trades'
import { createSyntheticActionSpace } from '../domain/space'
import type { DraftGameEvent, GameEvent } from '../contract/events'
import { createEventQuery, type EventQuery } from '../events/query'
import type { TriggerSnapshot } from './helpers/trigger-snapshot'
import { isPlayerSkippingCurrentHarvest } from './helpers/harvest-skip'
import type { ActionSpaceListenerPhase, CardListenerAction, CardListenerEvent } from './listener-contract'
import { snapshotCardListener } from './listener-contract'
import { planListenerOwnerGroups } from '../engine/matched-trigger'
import type { ActivateCardActionParams } from '../engine/activation-action'

export type CardListenerContext = ActionExecutionContext & {
  actionId: string
  phase: ActionHookPhase
  transactionEvents: readonly (GameEvent | DraftGameEvent)[]
  actionEvents?: readonly (GameEvent | DraftGameEvent)[]
  ownActionEvents?: readonly (GameEvent | DraftGameEvent)[]
  eventQuery: EventQuery
  result?: ActionExecutionResult
  choice?: string
  doable?: boolean
  extraData?: Record<string, unknown>
  cardId?: string
  actionCardId?: string
  pendingSourceCard?: string
  triggerPlayer?: PlayerState
  ownerPlayer?: PlayerState
  ownerCardId?: string
  ownerCardZone?: CardListenerOwnerZone
  effectPlayer?: PlayerState
  trueAction?: boolean
  triggerSnapshot?: TriggerSnapshot
  moorAction?: MoorActionContext
}

export type CardListenerContextInput =
  Omit<CardListenerContext, 'transactionEvents' | 'actionEvents' | 'eventQuery'> &
  Partial<Pick<CardListenerContext, 'transactionEvents' | 'actionEvents' | 'eventQuery'>>

export type CardListenerDispatchInput = CardListenerContextInput & { actionHooks: ActionHookRegistry | undefined }

export type CardListenerScope = 'player' | 'opponent' | 'any'
export type CardListenerZone = 'played' | 'hand'
export type CardListenerOwnerZone = CardListenerZone | 'activated'

export type CardListenerRegistration = ({
  actions: CardListenerAction[]
  actionSpaces?: never
  events?: never
  globalQuery?: never
} | {
  actionSpaces: 'all' | string[]
  actions?: never
  events?: never
  globalQuery?: never
  phases: ActionSpaceListenerPhase[]
} | {
  events: CardListenerEvent[]
  actions?: never
  actionSpaces?: never
  globalQuery?: never
} | {
  globalQuery: true
  actions?: never
  actionSpaces?: never
  events?: never
}) & {
  id: string
  previousIds?: readonly string[]
  cardIds?: string[]
  phases: ActionHookPhase[]
  scope?: CardListenerScope
  zones?: CardListenerZone[]
  mandatory?: boolean
  beforeAdmission?: 'triggerOnly' | 'afterCollect'
  requiresNewPlacement?: true
  requiresTrueAction?: true
  preScoring?: boolean | 'only'
  allowAnytimeReentry?: boolean
  replacesTurn?: boolean
  monotoneFenceCost?: boolean
  blockedAnytimeInteractionKinds?: readonly InteractionRequest['kind'][]
  deriveCardCostCandidate?: (
    context: CardListenerContext,
    candidate: CardCostCandidate,
  ) => CardCostCandidate | readonly CardCostCandidate[] | null
  cardCostCandidateMandatory?: boolean
  handler?: (context: CardListenerContext) => ActionHookResult | void
}

export type CardListenerInvocation =
  | { kind: 'handler'; registration: CardListenerRegistration; context: CardListenerContext }
  | {
      kind: 'deriveCardCostCandidate'
      registration: CardListenerRegistration
      context: CardListenerContext
      candidate: CardCostCandidate
    }

export type CardListenerInvocationInterceptor = <T>(
  invocation: CardListenerInvocation,
  invoke: (context: CardListenerContext) => T,
) => T

let invocationInterceptor: CardListenerInvocationInterceptor | undefined

export const setCardListenerInvocationInterceptor = (
  interceptor: CardListenerInvocationInterceptor | undefined,
): void => {
  invocationInterceptor = interceptor
}

const invokeCardListener = <T>(
  invocation: CardListenerInvocation,
  invoke: (context: CardListenerContext) => T,
): T => (invocationInterceptor ? invocationInterceptor(invocation, invoke) : invoke(invocation.context))

export const invokeCardCostCandidateTransform = (
  registration: CardListenerRegistration,
  context: CardListenerContext,
  candidate: CardCostCandidate,
): CardCostCandidate | readonly CardCostCandidate[] | null => {
  const derive = registration.deriveCardCostCandidate
  if (!derive) return null
  return invokeCardListener(
    { kind: 'deriveCardCostCandidate', registration, context, candidate },
    (listenerContext) => derive(listenerContext, candidate),
  )
}

export const getRegisteredCardListeners = (): CardListenerRegistration[] => {
  return requireActiveCardRegistry('getRegisteredCardListeners').getAllListeners()
}

const DEFAULT_LISTENER_ZONES: readonly CardListenerZone[] = ['played']

const listenerZones = (registration: CardListenerRegistration): readonly CardListenerZone[] =>
  registration.zones?.length ? registration.zones : DEFAULT_LISTENER_ZONES

const getPlayerCardRefs = (
  player: PlayerState,
  zones: readonly CardListenerZone[],
): Array<{ cardId: string; zone: CardListenerZone }> => {
  const refs: Array<{ cardId: string; zone: CardListenerZone }> = []
  if (zones.includes('played')) {
    refs.push(...(player.improvements ?? []).map((cardId) => ({ cardId, zone: 'played' as const })))
    refs.push(...(player.minorPlayed ?? []).map((cardId) => ({ cardId, zone: 'played' as const })))
    refs.push(...(player.occupationPlayed ?? []).map((cardId) => ({ cardId, zone: 'played' as const })))
  }
  if (zones.includes('hand')) {
    refs.push(...(player.minorHand ?? []).map((cardId) => ({ cardId, zone: 'hand' as const })))
    refs.push(...(player.occupationHand ?? []).map((cardId) => ({ cardId, zone: 'hand' as const })))
  }
  return refs
}

const findPlayerCardRef = (
  player: PlayerState,
  cardId: string,
  zones: readonly CardListenerZone[],
) => getPlayerCardRefs(player, zones).find((ref) => ref.cardId === cardId)

const matchesListenerAction = (
  registration: CardListenerRegistration,
  contextActionId: string,
): boolean => {
  const actions = registration.actions
  if (!actions) return false
  return actions.some(action => action === contextActionId)
}

const matchesListener = (
  registration: CardListenerRegistration,
  context: CardListenerContext,
) => {
  if (registration.requiresTrueAction && context.trueAction === false) return false
  if (registration.actionSpaces) {
    if (!context.actionSpaceUse || registration.requiresNewPlacement && !context.actionSpaceUse.newPlacement) return false
    if (registration.actionSpaces !== 'all' && !registration.actionSpaces.includes(context.space.id)) return false
    return registration.phases.includes(context.phase)
  }
  if (context.actionSpaceUse && registration.globalQuery !== true) return false
  if (!registration.actions && !registration.events && registration.globalQuery !== true) return false
  if (registration.events && !context.actionEvents?.some(event => registration.events?.some(target => target === event.type))) {
    return false
  }
  if (registration.actions && !matchesListenerAction(registration, context.actionId)) {
    return false
  }
  if (registration.phases && !registration.phases.includes(context.phase)) {
    return false
  }
  return true
}

const playerListenerCardIds = (player: PlayerState): string[] => [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
    ...(player.minorHand ?? []),
    ...(player.occupationHand ?? []),
]

const listenerCardIds = (context: CardListenerContext): string[] => [
  ...playerListenerCardIds(context.player),
  ...(context.state.players ?? []).flatMap(playerListenerCardIds),
]

const getBaseListeners = (context?: CardListenerContext): CardListenerRegistration[] => {
  const active = requireActiveCardRegistry('getBaseListeners')
  return context
    ? active.getCandidateListeners(listenerCardIds(context))
    : active.getAllListeners()
}

const getAllListeners = (context?: CardListenerContext): CardListenerRegistration[] => {
  const base = getBaseListeners(context)
  const sessionCtx = getCurrentSessionContext()
  if (!sessionCtx || sessionCtx.customListeners.length === 0) return base
  return [...base, ...sessionCtx.customListeners]
}

const getOrderedListeners = (
  context: CardListenerContext,
  listeners?: readonly CardListenerRegistration[],
) =>
  (listeners ? [...listeners] : getAllListeners(context))
    .filter((registration) => matchesListener(registration, context))
    .sort((left, right) => left.id.localeCompare(right.id))

const normalizeCardListenerContext = (
  context: CardListenerContextInput,
): CardListenerContext => {
  const transactionEvents = context.transactionEvents ?? []
  return {
    ...context,
    trueAction: typeof context.trueAction === 'boolean' ? context.trueAction : context.actionContext?.trueAction !== false,
    transactionEvents,
    eventQuery: context.eventQuery ?? createEventQuery(transactionEvents),
  }
}

type RunCardListenersOptions = {
  stampFlowOwner?: boolean
}

const stampFlowOwner = (flow: ActionFlow, ownerPlayerId: string): ActionFlow =>
  flow.targetPlayerId ? flow : { ...flow, targetPlayerId: ownerPlayerId }

export const runCardListeners = (
  context: CardListenerDispatchInput,
  listeners?: readonly CardListenerRegistration[],
  options: RunCardListenersOptions = {},
) => {
  const results: ActionHookResult[] = []
  getMatchingListeners(context, listeners).forEach((entry) => {
    const result = executeCardListener(entry.registration, context, listenerOwnerOptions(entry))
    if (result) {
      const flow = result.flow && options.stampFlowOwner && entry.ownerPlayerId
        ? stampFlowOwner(result.flow, entry.ownerPlayerId)
        : result.flow
      results.push(flow === result.flow ? result : { ...result, flow })
    }
  })
  return results
}

export type MatchedCardListener =
  | {
      registration: CardListenerRegistration
      cardId: ''
      ownerPlayerId: ''
      ownerCardZone?: undefined
    }
  | {
      registration: CardListenerRegistration
      cardId: string
      ownerPlayerId: string
      ownerCardZone: CardListenerOwnerZone
    }

export type CardListenerOwnerOptions = {
  ownerPlayerId?: string
  ownerCardId?: string
  ownerCardZone?: CardListenerOwnerZone
}

export const listenerOwnerOptions = (
  entry: MatchedCardListener,
): CardListenerOwnerOptions => ({
  ownerPlayerId: entry.ownerPlayerId || undefined,
  ownerCardId: entry.cardId || undefined,
  ownerCardZone: entry.ownerCardZone,
})

const findPlayerById = (state: GameState, playerId?: string) =>
  (state.players ?? []).find((player) => player.id === playerId)

const resolveOwnerPlayer = (
  registration: CardListenerRegistration,
  context: CardListenerContext,
  owner?: CardListenerOwnerOptions,
) => {
  if (context.ownerPlayer) return context.ownerPlayer
  const ownerPlayerId = owner?.ownerPlayerId
  if (ownerPlayerId) {
    const byId = findPlayerById(context.state, ownerPlayerId)
    if (byId) return byId
  }
  const scope = registration.scope ?? 'player'
  if (scope === 'player') return context.player
  if (!registration.cardIds?.length) return context.player
  if (scope === 'opponent') {
    const zones = listenerZones(registration)
    return (context.state.players ?? []).find(
      (player) =>
        player.id !== context.player.id &&
        registration.cardIds!.some((cardId) => findPlayerCardRef(player, cardId, zones)),
    ) ?? context.player
  }
  const zones = listenerZones(registration)
  return (context.state.players ?? []).find((player) =>
    registration.cardIds!.some((cardId) => findPlayerCardRef(player, cardId, zones)),
  ) ?? context.player
}

export const buildCardListenerContext = (
  registration: CardListenerRegistration,
  context: CardListenerDispatchInput,
  owner?: string | CardListenerOwnerOptions,
): CardListenerContext => {
  const baseContext = normalizeCardListenerContext(context)
  const ownerOptions =
    typeof owner === 'string' ? { ownerPlayerId: owner } : owner
  const triggerPlayer = baseContext.triggerPlayer ?? baseContext.player
  const ownerPlayer = resolveOwnerPlayer(registration, baseContext, ownerOptions)
  const effectPlayer = baseContext.effectPlayer ?? ownerPlayer ?? triggerPlayer
  return {
    ...baseContext,
    triggerPlayer,
    ownerPlayer,
    ownerCardId: ownerOptions?.ownerCardId ?? baseContext.ownerCardId,
    ownerCardZone: ownerOptions?.ownerCardZone ?? baseContext.ownerCardZone,
    effectPlayer,
  }
}

export const getMatchingListeners = (
  context: CardListenerContextInput,
  listeners?: readonly CardListenerRegistration[],
): MatchedCardListener[] => {
  const listenerContext = normalizeCardListenerContext(context)
  const isCardPlay = listenerContext.actionId === 'occupation' || listenerContext.actionId === 'improvement'
  const isTrailing = listenerContext.phase === 'after' || listenerContext.phase === 'immediatelyAfter'
  const playedCardId = isCardPlay && isTrailing
    ? listenerContext.choice?.replace(/^(?:major|minor):/, '')
    : undefined
  const triggerPlayerId = (listenerContext.triggerPlayer ?? listenerContext.player).id
  const canRespond = (ownerPlayerId: string, ref: NonNullable<ReturnType<typeof findPlayerCardRef>>) =>
    ref.zone !== 'played' || ownerPlayerId !== triggerPlayerId || ref.cardId !== playedCardId
  const matched: MatchedCardListener[] = []
  getOrderedListeners(listenerContext, listeners).forEach((registration) => {
    if (!registration.cardIds || registration.cardIds.length === 0) {
      matched.push({ registration, cardId: '', ownerPlayerId: '' })
      return
    }
    const scope = registration.scope ?? 'player'
    const zones = listenerZones(registration)
    for (const cardId of registration.cardIds) {
      if (scope === 'player') {
        const ref = findPlayerCardRef(listenerContext.player, cardId, zones)
        if (ref && canRespond(listenerContext.player.id, ref)
          && !isPlayerSkippingCurrentHarvest(listenerContext.state, listenerContext.player)) {
          matched.push({
            registration,
            cardId,
            ownerPlayerId: listenerContext.player.id,
            ownerCardZone: ref.zone,
          })
        }
      } else if (scope === 'opponent') {
        for (const p of listenerContext.state.players ?? []) {
          const ref = findPlayerCardRef(p, cardId, zones)
          if (
            p.id !== listenerContext.player.id &&
            ref &&
            canRespond(p.id, ref) &&
            !isPlayerSkippingCurrentHarvest(listenerContext.state, p)
          ) {
            matched.push({ registration, cardId, ownerPlayerId: p.id, ownerCardZone: ref.zone })
          }
        }
      } else {
        for (const p of listenerContext.state.players ?? []) {
          const ref = findPlayerCardRef(p, cardId, zones)
          if (ref && canRespond(p.id, ref) && !isPlayerSkippingCurrentHarvest(listenerContext.state, p)) {
            matched.push({ registration, cardId, ownerPlayerId: p.id, ownerCardZone: ref.zone })
            break
          }
        }
      }
    }
  })
  if (listenerContext.phase === 'after' && (listenerContext.actionSpaceUse || listenerContext.actionId === 'receive')) {
    const owned = new Set([...listenerContext.player.improvements, ...listenerContext.player.minorPlayed, ...listenerContext.player.occupationPlayed])
    const phase = listenerContext.actionSpaceUse ? 'afterCollect' : 'afterReceive'
    for (const source of timedRuleSources(listenerContext.state, listenerContext.player, id => getCardEffect(id)?.timedRules ?? [], listenerContext.transactionEvents)) {
      if (owned.has(source.cardId) || !source.rules.some(rule => rule.at.phase === phase)) continue
      const registration = retainedTimedListener(source.cardId, phase, source.rules)
      matched.push({ registration, cardId: source.cardId, ownerPlayerId: listenerContext.player.id, ownerCardZone: 'activated' })
    }
  }
  return matched
}

export const executeCardListener = (
  registration: CardListenerRegistration,
  context: CardListenerDispatchInput,
  options?: CardListenerOwnerOptions,
): ActionHookResult | undefined => {
  const handler = registration.handler
  if (!handler) return undefined
  const listenerContext = buildCardListenerContext(registration, context, options)
  if (registration.requiresTrueAction && listenerContext.trueAction === false) return undefined
  const result = invokeCardListener(
    { kind: 'handler', registration, context: listenerContext },
    (invocationContext) => handler(invocationContext),
  )
  return result ?? undefined
}

export const collectBeforeActionSpaceUseFlows = (
  actionHooks: ActionHookRegistry | undefined,
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
  use: NonNullable<ActionExecutionContext['actionSpaceUse']>,
  actionContext: Record<string, unknown> | undefined,
): ActionFlow[] => {
  const sources: Array<MatchedCardListener & Pick<ActivateCardActionParams, 'actionId' | 'actionSpaceUse'>> = []
  for (const target of ['space', 'placement'] as const) {
    const context = {
      actionHooks,
      state,
      player,
      space,
      actionId: target === 'space' ? space.id : 'place-farmer',
      ...(target === 'space' ? { actionSpaceUse: use } : {}),
      phase: 'before' as const,
      actionContext,
    }
    for (const entry of getMatchingListeners(context)) {
      if (!use.newPlacement && entry.registration.requiresNewPlacement) continue
      sources.push({ ...entry, actionId: context.actionId, actionSpaceUse: context.actionSpaceUse })
    }
  }
  return planListenerOwnerGroups(sources, state, player.id).map(({ ownerPlayerId, listeners }): ActionFlow => {
    const children: ActionFlow[] = listeners.map(entry => {
      const params: ActivateCardActionParams = {
        listenerId: entry.registration.id, cardId: entry.cardId,
        phase: 'before', actionId: entry.actionId, actionSpaceUse: entry.actionSpaceUse,
        beforeSpaceId: space.id, triggerPlayerId: player.id,
        ownerPlayerId: entry.ownerPlayerId, ownerCardZone: entry.ownerCardZone,
        mandatory: entry.registration.mandatory === true,
        event: { actionContext: { ...actionContext, targetSpaceId: space.id } },
      }
      return { type: 'leaf', actionId: 'activate-card', sourceCard: entry.cardId, targetPlayerId: ownerPlayerId, params }
    })
    return children.length === 1 ? children[0]!
      : { type: 'parallel', mode: 'trigger-select', targetPlayerId: ownerPlayerId, children }
  })
}

const retainedTimedListener = (cardId: string, phase: 'afterReceive' | 'afterCollect', rules: readonly import('../contract/rule-plans').TimedRule[]): CardListenerRegistration => snapshotCardListener({
  id: `activated-timed:${phase}:${cardId}`, cardIds: [cardId],
  ...(phase === 'afterReceive' ? { actions: ['receive'] satisfies CardListenerAction[] } : { actionSpaces: 'all' as const }),
  phases: ['after'], mandatory: true,
  handler: context => {
    const flow = timedEventFlow(context, cardId, rules, phase)
    return flow ? { flow, sourceCard: cardId } : undefined
  },
}, cardId)

export const getListenerById = (listenerId: string): CardListenerRegistration | undefined => {
  const active = requireActiveCardRegistry('getListenerById')
  if (listenerId.startsWith('activated-timed:')) {
    const offset = listenerId.indexOf(':', 'activated-timed:'.length)
    const phase = listenerId.slice('activated-timed:'.length, offset)
    const cardId = listenerId.slice(offset + 1)
    if (phase === 'afterReceive' || phase === 'afterCollect') {
      const rules = (getCardEffect(cardId)?.timedRules ?? []).filter(rule => rule.retainAfterCardLeaves && rule.at.phase === phase)
      if (rules.length) return retainedTimedListener(cardId, phase, rules)
    }
  }
  const listeners = [...(getCurrentSessionContext()?.customListeners ?? []), ...active.getAllListeners()]
  return listeners.find(listener => listener.id === listenerId)
    ?? listeners.find(listener => listener.previousIds?.includes(listenerId))
}

export const collectComputeChoiceCandidates = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  actionContext?: Record<string, unknown>,
  sourceCard?: string,
  actionHooks?: ActionHookRegistry,
): import('../contract/types').ActionChoiceOption[] => {
  const baseCtx: CardListenerDispatchInput = {
    actionHooks,
    state,
    player,
    space: makeDummySpace(actionId),
    actionId,
    phase: 'computeChoiceCandidates' as ActionHookPhase,
    actionContext,
    sourceCard,
  }
  const out: import('../contract/types').ActionChoiceOption[] = []
  for (const matched of getMatchingListeners(baseCtx)) {
    const result = executeCardListener(matched.registration, baseCtx, listenerOwnerOptions(matched))
    if (result?.extraOptions) {
      out.push(...result.extraOptions)
    }
  }
  return out
}

export const collectComputeExchanges = (
  state: GameState,
  player: PlayerState,
  window: string,
  actionHooks?: ActionHookRegistry,
): Trade[] => {
  const baseCtx: CardListenerDispatchInput = {
    actionHooks,
    state,
    player,
    space: makeDummySpace('compute-exchanges'),
    actionId: 'compute-exchanges',
    phase: 'computeExchanges' as ActionHookPhase,
    extraData: { window },
  }
  const out: Trade[] = []
  for (const matched of getMatchingListeners(baseCtx)) {
    const result = executeCardListener(matched.registration, baseCtx, listenerOwnerOptions(matched))
    if (!result?.extraExchanges) continue
    const ownerCardId = matched.registration.cardIds?.[0] ?? 'unknown'
    for (const ex of result.extraExchanges) {
      out.push(exchangeToTrade(ex, ownerCardId))
    }
  }
  return out
}

const makeDummySpace = (actionId: string): ActionSpace => createSyntheticActionSpace(`${actionId}-cost-preview`)

type CardChoicePolicyContext = Pick<CardListenerDispatchInput, 'state' | 'player' | 'actionHooks' | 'params' | 'actionContext' | 'sourceCard' | 'actionCardId' | 'extraData'> & {
  actionId: 'improvement' | 'occupation'
  space?: ActionSpace
}

export function createCardChoicePolicy(context: CardChoicePolicyContext) {
  const base = { ...context, space: context.space ?? makeDummySpace(context.actionId), phase: 'isDoable' as const, doable: true }
  let matched: MatchedCardListener[] | undefined
  return (choice: string) => {
    matched ??= getMatchingListeners(base)
    if (matched.length === 0) return { doable: true, reserveResources: undefined }
    const invocation = { ...base, choice }
    let doable = true
    let reserveResources: Partial<Resource> | undefined
    for (const entry of matched) {
      const result = executeCardListener(entry.registration, invocation, listenerOwnerOptions(entry))
      if (!result) continue
      if (result.doable === false) doable = false
      if (!result.reserveResources) continue
      reserveResources ??= {}
      for (const [key, amount] of Object.entries(result.reserveResources)) {
        if (typeof amount !== 'number' || amount <= 0) continue
        const resource = key as keyof Resource
        reserveResources[resource] = Math.max(reserveResources[resource] ?? 0, amount)
      }
    }
    return { doable, reserveResources }
  }
}

export function collectCardChoicePolicy(context: CardChoicePolicyContext & { choice: string }) {
  return createCardChoicePolicy(context)(context.choice)
}

export type FarmChoiceCostAdjustments = {
  costs: Partial<Resource>
  costAttribution: ActionCostAttribution[]
  trades: Trade[]
  bonuses: Bonus[]
  fenceRate?: ActionHookResult['fenceRate']
  paymentResourceProviders: CardProvidedPaymentResourceProvider[]
}

export const collectFarmChoiceCostAdjustments = (
  actionHooks: ActionHookRegistry,
  state: GameState,
  player: PlayerState,
  actionId: string,
  params: Record<string, unknown>,
  space?: ActionSpace,
  invocation?: Pick<ActionExecutionContext, 'sourceCard' | 'actionContext'>,
): FarmChoiceCostAdjustments => {
  const ctx: ActionHookContext & Pick<CardListenerDispatchInput, 'actionHooks'> = {
    ...invocation,
    actionHooks,
    state,
    player,
    space: space ?? makeDummySpace(actionId),
    params,
    actionId,
    phase: 'computeCosts',
    transactionEvents: [],
    eventQuery: createEventQuery([]),
  }
  const aggregated: FarmChoiceCostAdjustments = {
    costs: {},
    costAttribution: [],
    trades: [],
    bonuses: [],
    paymentResourceProviders: [],
  }
  const merge = (costs?: Partial<Resource>) => {
    if (!costs) return
    for (const [key, value] of Object.entries(costs)) {
      if (typeof value !== 'number') continue
      const k = key as keyof Resource
      aggregated.costs[k] = (aggregated.costs[k] ?? 0) + value
    }
  }
  const mergeResult = (result: ActionHookResult) => {
    merge(result.costs)
    if (result.costAttribution) aggregated.costAttribution.push(...result.costAttribution)
    if (result.trades) aggregated.trades.push(...result.trades)
    if (result.bonuses) aggregated.bonuses.push(...result.bonuses)
    if (result.fenceRate && (!aggregated.fenceRate || result.fenceRate.fencesPerWood > aggregated.fenceRate.fencesPerWood)) {
      aggregated.fenceRate = result.fenceRate
    }
    if (result.paymentResourceProviders) {
      aggregated.paymentResourceProviders.push(...result.paymentResourceProviders)
    }
  }
  requireActionHookRegistry(actionHooks).run(ctx).forEach(mergeResult)
  for (const entry of getMatchingListeners(ctx)) {
    const result = executeCardListener(entry.registration, ctx, listenerOwnerOptions(entry))
    if (result) mergeResult(result)
  }
  return aggregated
}

export const collectComputeCostsForFarmChoice = (
  actionHooks: ActionHookRegistry,
  state: GameState,
  player: PlayerState,
  actionId: string,
  params: Record<string, unknown>,
  space?: ActionSpace,
): Partial<Resource> =>
  collectFarmChoiceCostAdjustments(actionHooks, state, player, actionId, params, space).costs
