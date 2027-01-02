import { continuationHostIdOf, inheritContinuationHost } from './continuation-host'
import { createMoorSpecialActionSpace } from '../moor/special-action-space'
import { actionSpaceQueryContext } from './space-use-nodes'
import { inheritPrimaryBody } from './primary-body-nodes'
import { inheritSpaceEffectSource } from './effect-source'
import { captureSpaceUseEvents } from './space-use-runtime'
import { preparePrimaryCompletions, executeCompletionPhase } from './completion-runtime'
import { canStartBefore, evaluateFlowDoable, isActionDoableInFlowContext, isActionVetoedInFlowContext, startableTargets } from '../actions/flow'
import type {
  ActionDefinition,
  ActionExecutionContext,
  ActionExecutionResult,
  ActionFlow,
  InternalActionChild,
  PlayerState,
  ActionChoiceOption,
  InteractionRequest,
  Resource,
} from '../contract/types'
import {
  ActionNode,
  OrNode,
  ParallelNode,
  SequenceNode,
  XorNode,
} from './nodes'
import { resolveChoiceSourceCard } from './nodes/interaction-helpers'
import {
  getChoiceLabel,
  getNodeSourceCard,
  getReplaceAwareChoiceLabel,
} from './nodes/interaction-helpers'
import type { EngineNode, EngineStepResult } from './types'
import {
  executeCardListener,
  getListenerById,
} from '../cards/card-listeners'
import { getCardEffect } from '../cards/card-effects'
import { incCardUsed } from '../cards/helpers/card-state'
import type { EngineInternals } from './engine-internals'
import {
  affordableChoiceCandidates,
  appendComputeArgsOptions,
  applyDefaultSourceCardToFlow,
  applyBeforeHostContributions,
  applyInteractionRequest,
  buildChoiceExecutionContext,
  buildPhaseTrailingNodes,
  buildFollowUpNodes,
  buildListenerEvent,
  buildOwnedFlowNode,
  buildFlowNode,
  buildReplacementChoiceNode,
  canActionContinueWithoutBeforeTriggers,
  getBeforeContinuationContext,
  canStartNode,
  enforceCompositeContinuationMandatory,
  findActionNode,
  getNodeDescriptionPreview,
  getNodeFarmTarget,
  firstDescriptionEffect,
  maybeBuildChoiceCandidates,
  normalizeFollowUpAction,
  mergeContextIntoFlow,
  pendingEnvelopeFromHostNode,
  resolveSubtree,
  stampBeforeHostNode,
  stampOwner,
  stampContinuationParentHost,
  stampSuppressedBeforeListeners,
} from './engine-utils'
import type { InteractionContextSnapshot, PendingEnvelope } from './types'
import { isActivateCardActionNode, type ActivateCardActionNode } from './activation-action'
import { evaluateTriggerSelect, type TriggerSelectEvaluation, type TriggerSelectEvaluationOptions } from './trigger-select'
import { autoResolvedTriggerChild, recordTriggerChild } from './trigger-auto-resolve'
import {
  getSuppressedBeforeListenerIds,
  withInjectedAnytimeResultFlag,
} from './action-context-flags'
import { eventsToLogEntries } from '../events/log-mapper'
import type { GameEvent } from '../contract/events'
import { createEventQuery } from '../events/query'
import { createBufferedEventSink, emitCardTriggered } from './card-trigger-events'
import { interactionRequestChoices } from './pending-validation'
import { activationEventReadContext, mergeContinuationEvents, preserveContinuationEventScopes, recordOwnActionEvents } from './continuation-events'
import { createTriggerSnapshot } from '../cards/helpers/trigger-snapshot'
import { applyComputeCostResults } from './compute-cost-results'
import { resolveExecutionSpace } from '../domain/space'
import { findPlayerById } from '../domain/player'

type EngineContext = {
  actionHooks: ActionExecutionContext['actionHooks']
  state: ActionExecutionContext['state']
  player: ActionExecutionContext['player']
  space: ActionExecutionContext['space']
  continuationOwnerPlayerId?: string
  canUseAnytimeAction?: () => boolean
  emitPrivateEvent?: ActionExecutionContext['emitPrivateEvent']
  reportProtectedObservation?: ActionExecutionContext['reportProtectedObservation']
}

const triggerSelectContextSnapshot = (context: EngineContext): InteractionContextSnapshot => ({
  params: undefined,
  costs: undefined,
  sourceCard: undefined,
  actionContext: typeof context.space?.id === 'string'
    ? { targetSpaceId: context.space.id }
    : undefined,
})

const hasStateLogSurface = (result: ActionExecutionResult): boolean => {
  if (result.type === 'fail') return true
  return false
}

const playerNamesForLog = (context: EngineContext): Record<string, string> =>
  Object.fromEntries(context.state.players.map((player) => [player.id, player.name]))

const actionNamesForLog = (
  int: EngineInternals,
  context: EngineContext,
): Record<string, string> =>
  Object.fromEntries([
    ...context.state.actionSpaces.map((space) => [space.id, space.nameKey] as const),
    ...[...int.registry.values()].map((action) => [action.id, action.nameKey] as const),
  ])

const appendDerivedLogsForEventOnlyResult = (
  int: EngineInternals,
  context: EngineContext,
  committed: readonly GameEvent[],
  result: ActionExecutionResult,
): void => {
  if (committed.length === 0 || hasStateLogSurface(result)) return
  const entries = eventsToLogEntries(committed, {
    playerNames: playerNamesForLog(context),
    actionNames: actionNamesForLog(int, context),
  })
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    int.log.append(entries[index]!)
  }
}

const recordEventLogDerivation = (
  int: EngineInternals,
  events: GameEvent[],
  result: ActionExecutionResult,
): void => {
  int.eventLogDerivations.push({ events, result })
}

const clearEventLogDerivations = (int: EngineInternals): void => {
  int.eventLogDerivations.splice(0, int.eventLogDerivations.length)
}

const grantedActionIdsFromFlow = (flow: ActionFlow): string[] => {
  if (flow.type === 'leaf') {
    return flow.actionContext?.trueAction === false ? [flow.actionId] : []
  }
  return flow.children.flatMap((child) => grantedActionIdsFromFlow(child))
}

const flowSourceCard = (flow: ActionFlow): string | undefined =>
  flow.type === 'leaf' ? flow.sourceCard : undefined

const recordGrantedActionsFromFlow = (
  int: EngineInternals,
  flow: ActionFlow,
  player: PlayerState,
  state: EngineContext['state'],
  sourceCard?: string,
): void => {
  if (!sourceCard) return
  const actionIds = [...new Set(grantedActionIdsFromFlow(flow))]
  if (actionIds.length === 0) return
  const frame = int.events.beginFrame({
    actorPlayerId: player.id,
    sourceCardId: sourceCard,
  })
  actionIds.forEach((actionId) => {
    frame.sink.emit<'action.granted'>({
      type: 'action.granted',
      playerId: player.id,
      actionId,
      cardId: sourceCard,
    })
  })
  frame.complete(state)
}

const ensureEventState = (state: EngineContext['state']): void => {
  state.events ??= []
  state.nextEventSeq ??= 1
}

const currentEventReadContext = (
  int: EngineInternals,
  actionEvents?: readonly GameEvent[],
) => {
  const transactionEvents = [...int.events.currentTransactionEvents()]
  return {
    transactionEvents,
    actionEvents: actionEvents ? [...actionEvents] : undefined,
    eventQuery: createEventQuery(transactionEvents),
  }
}

const deferredHostEventReadContext = (
  int: EngineInternals,
  node: ActionNode,
) => {
  const liveEvents = int.events.currentTransactionEvents()
  const capturedTransactionEvents = node.deferredHostTransactionEvents ?? []
  const capturedIds = new Set(capturedTransactionEvents.map((event) => event.id))
  const transactionEvents = mergeContinuationEvents(capturedTransactionEvents, liveEvents)
  const actionEvents = mergeContinuationEvents(
    node.deferredHostActionEvents ?? [],
    liveEvents.filter((event) => !capturedIds.has(event.id)),
  )
  return {
    transactionEvents,
    actionEvents,
    eventQuery: createEventQuery(transactionEvents),
  }
}

const eventReadContextForActivation = (
  int: EngineInternals,
  params: ActivateCardActionNode['params'],
) => activationEventReadContext(params, int.events.currentTransactionEvents())

const commitIfEngineComplete = (
  int: EngineInternals,
  context: EngineContext,
  result: ActionExecutionResult,
): void => {
  if (int.pendingNodeIdRef.value !== null) return
  if (int.tree.nextUnresolved()) return
  commitOpenEventTransaction(int, context, result)
}

const commitOpenEventTransaction = (
  int: EngineInternals,
  context: EngineContext,
  result: ActionExecutionResult,
): void => {
  ensureEventState(context.state)
  const committed = int.events.commitTransaction(context.state)
  preserveContinuationEventScopes(int, committed)
  appendDerivedLogsForEventOnlyResult(int, context, committed, result)
  clearEventLogDerivations(int)
}

const triggerSelectEvaluationOptions = (
  int: EngineInternals,
  context: ActionExecutionContext,
  node: ParallelNode,
): TriggerSelectEvaluationOptions => ({
  canStartFlow: (flow, flowContext) => evaluateFlowDoable(flow, { ...flowContext, actionHooks: int.hooks.actionHooks }, (actionId) => int.registry.getRequired(actionId)),
  canStartNode: (child, childContext) => canStartNode(int, childContext, child),
  canContinueWithoutTriggers: (actionId, resources) => {
    const hostContext = getBeforeContinuationContext(int, context, node, actionId)
    return canActionContinueWithoutBeforeTriggers(
      int,
      { ...hostContext, ...currentEventReadContext(int) },
      hostContext.actionId,
      resources,
    )
  },
  canReachContinuationThroughTriggers: (actionId, resources) => {
    const hostContext = getBeforeContinuationContext(int, context, node, actionId)
    const action = int.registry.get(hostContext.actionId)
    if (!action) return false
    const scopedContext = withResourcePreview(hostContext, resources)
    return isActionDoableInFlowContext({
      ...scopedContext, actionHooks: int.hooks.actionHooks, ...currentEventReadContext(int), actionId: hostContext.actionId, action,
      actionContext: { ...scopedContext.actionContext, skipBeforeTriggers: true },
      resolveAction: actionId => int.registry.get(actionId),
    })
  },
})

const withResourcePreview = (
  context: ActionExecutionContext,
  resources?: Resource,
): ActionExecutionContext => {
  if (!resources) return context
  const player = {
    ...context.player,
    resources: { ...resources },
  }
  return {
    ...context,
    player,
    state: {
      ...context.state,
      players: (context.state.players ?? []).map((entry) =>
        entry.id === player.id ? player : entry),
    },
  }
}

const actionContextForNode = (
  node: ActionNode,
  int?: EngineInternals,
): ActionExecutionContext['actionContext'] =>
  withInternalPaymentInfo(
    node.beforePhaseResolved
      ? { ...(node.actionContext ?? {}), skipBeforeTriggers: true }
      : node.actionContext,
    node,
    int,
  )

const paymentInfoFromResult = (result: ActionExecutionResult): ActionExecutionResult | Record<string, unknown> => {
  if (result.type !== 'ok') return result
  const extraData = result.extraData ?? {}
  const resourcesPaid = result.resourcesPaid ?? extraData.resourcesPaid
  const paymentInfo: Record<string, unknown> = {}
  if (resourcesPaid !== undefined) paymentInfo.resourcesPaid = resourcesPaid
  if (extraData.feeIndex !== undefined) paymentInfo.feeIndex = extraData.feeIndex
  if (extraData.originalFeeIndex !== undefined) paymentInfo.originalFeeIndex = extraData.originalFeeIndex
  if (extraData.returnedCardId !== undefined) paymentInfo.returnedCardId = extraData.returnedCardId
  return Object.keys(paymentInfo).length > 0 ? paymentInfo : result
}

const withInternalPaymentInfo = (
  actionContext: ActionExecutionContext['actionContext'],
  node: ActionNode,
  int?: EngineInternals,
): ActionExecutionContext['actionContext'] => {
  if (!int || !node.internalHostNodeId || !node.internalPaymentInfoFrom) return actionContext
  const result = int.internalChildResults.get(node.internalHostNodeId)?.[node.internalPaymentInfoFrom]
  if (!result) return actionContext
  return {
    ...(actionContext ?? {}),
    paymentInfo: paymentInfoFromResult(result),
  }
}

const recordInternalResult = (
  int: EngineInternals,
  hostNodeId: string | undefined,
  resultKey: string | undefined,
  result: ActionExecutionResult,
): void => {
  if (!hostNodeId || !resultKey) return
  const hostResults = int.internalChildResults.get(hostNodeId) ?? {}
  hostResults[resultKey] = result
  int.internalChildResults.set(hostNodeId, hostResults)
}

const recordInternalChildResult = (
  int: EngineInternals,
  node: ActionNode,
  result: ActionExecutionResult,
): void => {
  recordInternalResult(int, node.internalHostNodeId, node.internalResultKey, result)
}

const recordDeferredHostResult = (
  int: EngineInternals,
  node: ActionNode,
  result: ActionExecutionResult,
): void => {
  recordInternalResult(
    int,
    node.deferredHostResultTargetNodeId,
    node.deferredHostResultKey,
    result,
  )
}

const blockingBeforeHostChildResult = (
  int: EngineInternals,
  node: ActionNode,
): Extract<ActionExecutionResult, { type: 'fail' }> | null => {
  const result = node.deferredHostResult
  if (result?.type !== 'ok') return null
  const requiredChildren =
    result.internalChildren?.beforeHostListeners?.filter((child) => child.resultKey) ?? []
  if (requiredChildren.length === 0) return null
  const hostResults = int.internalChildResults.get(node.internalHostNodeId ?? node.id) ?? {}
  for (const child of requiredChildren) {
    const childResult = hostResults[child.resultKey!]
    if (!childResult) return { type: 'fail', errorKey: 'log.payFail' }
    if (childResult.type === 'fail') return childResult
    if (childResult.type !== 'ok') return { type: 'fail', errorKey: 'log.payFail' }
  }
  return null
}

export const awaitsOnlyCommit = (int: EngineInternals, node: EngineNode): boolean =>
  node instanceof ActionNode && node.deferredHostResult !== undefined && blockingBeforeHostChildResult(int, node) === null

const copyInternalMetadataToPending = (node: ActionNode): void => {
  const pending = node.getPending()
  if (!pending) return
  pending.internalHostNodeId = node.internalHostNodeId
  pending.internalResultKey = node.internalResultKey
  pending.internalPaymentInfoFrom = node.internalPaymentInfoFrom
}

const buildInternalActionChildNodes = (
  int: EngineInternals,
  hostNodeId: string,
  children: InternalActionChild[] | undefined,
  ownerPlayerId?: string,
): ActionNode[] =>
  (children ?? []).map((child) => {
    const node = new ActionNode(
      `internal-${hostNodeId}-${child.actionId}-${int.counterRef.value++}`,
      child.actionId,
      child.sourceCard,
      child.params,
      undefined,
      undefined,
      child.actionContext,
      undefined,
      hostNodeId,
      child.resultKey,
      child.paymentInfoFrom,
    )
    const host = int.tree.findNodeById(hostNodeId)
    if (host) inheritPrimaryBody(host, node)
    const childOwner = child.targetPlayerId ?? ownerPlayerId
    if (childOwner) node.ownerPlayerId = childOwner
    return node
  })

export const buildDeferredHostNode = (
  int: EngineInternals,
  hostNode: ActionNode,
  result: ActionExecutionResult,
  actionId: string,
  executionContext: Pick<ActionExecutionContext, 'sourceCard' | 'params' | 'actionContext' | 'actionSpaceUse'>,
  transactionEvents: readonly GameEvent[],
  actionEvents: readonly GameEvent[],
  choice?: string,
): ActionNode => {
  const node = new ActionNode(
    `internal-host-${hostNode.id}-${int.counterRef.value++}`,
    actionId,
    executionContext.sourceCard,
    executionContext.params,
    hostNode.choiceLabelKey,
    hostNode.choiceLabelParams,
    executionContext.actionContext,
  )
  inheritPrimaryBody(hostNode, node)
  node.actionSpaceUse = executionContext.actionSpaceUse
  node.ownerPlayerId = hostNode.ownerPlayerId
  node.mandatory = hostNode.mandatory
  node.internalHostNodeId = hostNode.id
  node.deferredHostResult = result
  node.deferredAfterHostCommitChildren =
    result.type === 'ok' ? result.internalChildren?.afterHostCommitListeners : undefined
  node.deferredAfterHostChildren =
    result.type === 'ok' ? result.internalChildren?.afterHostListeners : undefined
  node.deferredHostTransactionEvents = [...transactionEvents]
  node.deferredHostActionEvents = [...actionEvents]
  node.ownActionEvents = hostNode.ownActionEvents ? structuredClone(hostNode.ownActionEvents) : undefined
  node.deferredHostChoice = choice ?? hostNode.selectedBranchChoice
  node.deferredHostResultTargetNodeId = hostNode.internalHostNodeId
  node.deferredHostResultKey = hostNode.internalResultKey
  return node
}

const buildDeferredHostContinuationNode = (
  int: EngineInternals,
  sourceNode: ActionNode,
  result: ActionExecutionResult,
): ActionNode => {
  const node = new ActionNode(
    `internal-host-continuation-${sourceNode.id}-${int.counterRef.value++}`,
    sourceNode.actionId,
    sourceNode.sourceCard,
    sourceNode.params,
    sourceNode.choiceLabelKey,
    sourceNode.choiceLabelParams,
    sourceNode.actionContext,
  )
  node.ownerPlayerId = sourceNode.ownerPlayerId
  inheritPrimaryBody(sourceNode, node)
  node.actionSpaceUse = sourceNode.actionSpaceUse
  node.internalHostNodeId = sourceNode.internalHostNodeId
  node.deferredHostResult = result
  node.deferredAfterHostChildren = sourceNode.deferredAfterHostChildren
  node.deferredHostCommitCompleted = true
  node.deferredHostTransactionEvents = sourceNode.deferredHostTransactionEvents
  node.deferredHostActionEvents = sourceNode.deferredHostActionEvents
  node.ownActionEvents = sourceNode.ownActionEvents ? structuredClone(sourceNode.ownActionEvents) : undefined
  node.deferredHostTriggerSnapshot = sourceNode.deferredHostTriggerSnapshot
  node.deferredHostChoice = sourceNode.deferredHostChoice
  node.deferredHostResultTargetNodeId = sourceNode.deferredHostResultTargetNodeId
  node.deferredHostResultKey = sourceNode.deferredHostResultKey
  return node
}

const pendingEnvelopeChoices = (envelope: PendingEnvelope): ActionChoiceOption[] => {
  if (envelope.choices) return envelope.choices
  if (envelope.request.kind === 'choice') return envelope.request.options
  if (envelope.request.kind === 'farm-select') return envelope.request.options ?? []
  if (envelope.request.kind === 'select-trigger') return envelope.request.options
  return []
}

const isInactiveOptionalHost = (node: EngineNode): boolean =>
  node.optional === true && node.optionalActive === false

const optionalFee = (node: EngineNode) => {
  if (!(node instanceof SequenceNode) || !isInactiveOptionalHost(node)) return
  const first = findActionNode(node)
  if (first?.actionId === 'pay' || first?.actionId === 'return-to-space') return first
}

const nodeExecutionContext = (
  int: EngineInternals,
  context: EngineContext,
  actionNode: ActionNode,
): ActionExecutionContext => {
  const actionContext = actionContextForNode(actionNode, int)
  return {
    ...actionSpaceQueryContext(actionNode),
    actionHooks: int.hooks.actionHooks,
    state: context.state,
    player: context.player,
    space: resolveExecutionSpace(context.state, context.space, actionContext),
    params: actionNode.params,
    sourceCard: actionNode.sourceCard,
    actionContext,
    emitPrivateEvent: context.emitPrivateEvent,
    reportProtectedObservation: context.reportProtectedObservation,
  }
}

const optionalActionOptions = (
  int: EngineInternals,
  node: EngineNode,
  actionNode: ActionNode,
  executionContext: ActionExecutionContext,
  doable: boolean,
  value = actionNode.id,
): ActionChoiceOption[] => {
  const label = getChoiceLabel(node, int.registry) ?? {
    labelKey: actionNode.choiceLabelKey ?? int.registry.getRequired(actionNode.actionId).nameKey,
    labelParams: actionNode.choiceLabelParams,
  }
  const optionalDescription = getNodeDescriptionPreview(node, int.registry, executionContext)
  return [
    {
      value,
      labelKey: label.labelKey,
      ...(!doable ? { disabled: true } : {}),
      labelParams: label.labelParams,
      sourceCard: actionNode.sourceCard,
      effectPreview: firstDescriptionEffect(optionalDescription),
      descriptionPreview: optionalDescription,
      target: getNodeFarmTarget(node, executionContext),
    },
    { value: '__skip__', labelKey: 'ui.interactionOptionalSkip' },
  ]
}

const previewOptionalTrigger = (
  int: EngineInternals,
  context: EngineContext,
  offer: NonNullable<TriggerSelectEvaluation['optionalOffer']>,
): ActionChoiceOption[] | undefined => {
  const flow = applyDefaultSourceCardToFlow(offer.flow, offer.sourceCard)
  const preview = buildFlowNode({ registry: int.registry, counterRef: { value: 0 } }, flow, offer.child.ownerPlayerId)
  const first = findActionNode(preview)
  if (!first?.sourceCard || first.sourceCard !== offer.child.params.cardId || getCardEffect(first.sourceCard)?.resolveChoice) return undefined
  const execution = nodeExecutionContext(int, context, first)
  const check = { ...execution, ...currentEventReadContext(int) }
  if (!canStartNode(int, check, preview)) return undefined
  const replacement = int.hooks.applyComputeReplace({ ...check, actionId: first.actionId })
  if (replacement.alternatives.length || replacement.actionId !== first.actionId) return undefined
  const options = optionalActionOptions(int, preview, first, execution, true, offer.child.id)
  const description = options[0]?.descriptionPreview
  if (description?.kind === 'group' && description.operator === 'sequence' && flow.type === 'seq') {
    const target = flow.children[1]
    if (target?.type !== 'leaf' || target.sourceCard !== first.sourceCard || description.parts.length !== 2) return undefined
    const [fee, action] = description.parts
    if (fee?.kind !== 'action' || action?.kind !== 'action') return undefined
    const cost = fee.effectPreview
    if (cost?.kind !== 'payment' && cost?.kind !== 'resourceMovement') return undefined
    if (target.actionId === 'plow') return options
    if (target.actionId === 'occupation' &&
      (action.effectPreview?.kind === 'payment' || action.effectPreview?.kind === 'cardSelection')) return options
    return undefined
  }
  const effect = options[0]?.effectPreview
  if (!effect || description?.kind !== 'action') return undefined
  if (effect.kind === 'rule' && effect.description.kind === 'group' && !effect.description.parts.length) return undefined
  return options
}

const buildOptionalPrompt = (
  int: EngineInternals,
  context: EngineContext,
  node: EngineNode,
): EngineStepResult => {
  const actionNode = findActionNode(node)
  if (!actionNode) {
    resolveSubtree(node)
    return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
  }
  const action = int.registry.get(actionNode.actionId)
  if (!action) {
    throw new Error(`missing action definition: ${actionNode.actionId}`)
  }
  const executionContext = nodeExecutionContext(int, context, actionNode)
  const doable = canStartNode(int, { ...executionContext, ...currentEventReadContext(int) }, node)
  const offerable = !doable && node.requiresExplicitChoice === true
    && action.canBeOfferedByPlayer?.(context.state, context.player, executionContext) === true
    && !isActionVetoedInFlowContext({ ...executionContext, ...currentEventReadContext(int), actionId: actionNode.actionId })
  if (!doable && !offerable) {
    resolveSubtree(node)
    return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
  }
  let replacementTarget = node
  while (replacementTarget instanceof SequenceNode && replacementTarget.children.length === 1) {
    replacementTarget = replacementTarget.children[0]!
  }
  if (replacementTarget === actionNode) {
    const replacementContext = { ...executionContext, ...currentEventReadContext(int) }
    const replacement = int.hooks.applyComputeReplace({ ...replacementContext, actionId: actionNode.actionId })
    const choiceNode = buildReplacementChoiceNode(int, replacementContext, actionNode, replacement, node)
    if (choiceNode) {
      int.tree.insertAfter(node.id, [choiceNode])
      resolveSubtree(node)
      return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
    }
  }
  const optionalOptions = optionalActionOptions(int, node, actionNode, executionContext, doable)
  const optionalPromptKey = node.optionalPromptKey ?? 'ui.interactionOptionalAction'
  const request: InteractionRequest = { kind: 'choice', options: optionalOptions, anytimeWindow: node.anytimeWindow,
    ...(node.requiresExplicitChoice ? { requiresExplicitChoice: true } : {}) }
  node.setPending({
    hostNodeId: node.id,
    request,
    choices: optionalOptions,
    promptKey: optionalPromptKey,
    promptParams: undefined,
    sourceCard: actionNode.sourceCard,
    ownerNodeId: null,
    contextSnapshot: {
      params: actionNode.params,
      costs: undefined,
      sourceCard: actionNode.sourceCard,
      actionContext: actionContextForNode(actionNode, int),
    },
    effectiveOwnerPlayerId: node.ownerPlayerId,
  })
  int.pendingNodeIdRef.value = node.id
  return {
    type: 'choice',
    nodeId: node.id,
    choice: {
      promptKey: optionalPromptKey,
      options: optionalOptions,
    },
  }
}

const executeActivateCardAction = (
  int: EngineInternals,
  context: EngineContext,
  node: ActivateCardActionNode,
): EngineStepResult => {
  const params = node.params
  const ownerPlayerId = params.ownerPlayerId ?? node.ownerPlayerId
  const triggerPlayerId = params.triggerPlayerId
  const listener = getListenerById(params.listenerId)
  if (!listener) {
    node.resolve({})
    return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
  }
  const triggerPlayer =
    (triggerPlayerId
      ? findPlayerById(context.state, triggerPlayerId)
      : null) ?? context.player
  const effectPlayer =
    (ownerPlayerId
      ? findPlayerById(context.state, ownerPlayerId)
      : null) ?? triggerPlayer
  const eventActionContext = params.event.actionContext && typeof params.event.actionContext === 'object'
    ? params.event.actionContext as Record<string, unknown>
    : undefined
  const actionContext = actionContextForNode(node, int) ?? eventActionContext
  const event: Record<string, unknown> = {
    ...params.event,
    triggerPlayerId,
    ownerPlayerId,
    ownerCardId: params.cardId,
    ownerCardZone: params.ownerCardZone,
    mandatory: params.mandatory,
  }
  if (params.countCardUse !== undefined) event.countCardUse = params.countCardUse
  const eventReadContext = eventReadContextForActivation(int, params)
  const listenerContext = {
    actionHooks: int.hooks.actionHooks,
    state: context.state,
    player: triggerPlayer,
    triggerPlayer,
    ownerPlayer: effectPlayer,
    effectPlayer,
    space: params.moorAction ? createMoorSpecialActionSpace(params.moorAction.actionId)
      : resolveExecutionSpace(context.state, context.space, actionContext),
    actionId: params.actionId,
    phase: params.phase,
    actionContext,
    ...eventReadContext,
    ...event,
    triggerSnapshot: params.triggerSnapshot,
    moorAction: params.moorAction,
    ...(params.actionSpaceUse ? { actionSpaceUse: params.actionSpaceUse } : {}),
  }
  const result = executeCardListener(listener, listenerContext, {
    ownerPlayerId,
    ownerCardId: params.cardId,
    ownerCardZone: params.ownerCardZone,
  })
  if (
    params.cardId &&
    result &&
    params.countCardUse !== false &&
    result.countCardUse !== false
  ) {
    incCardUsed(effectPlayer, params.cardId)
  }
  const normalizedFollowUps = (result?.followUpActions ?? []).map((followUp) =>
    normalizeFollowUpAction(followUp, result?.sourceCard),
  )
  if (result?.flow || normalizedFollowUps.length > 0) {
    const insertedNodes: EngineNode[] = []
    const flowPlayer = params.beforeSpaceId ? triggerPlayer : effectPlayer
    if (result?.flow) {
      const flow = applyDefaultSourceCardToFlow(result.flow, result.sourceCard)
      recordGrantedActionsFromFlow(int, flow, flowPlayer, context.state, flowSourceCard(flow) ?? result.sourceCard)
      const body = buildOwnedFlowNode(int, flow, flowPlayer.id, actionContext)
      if (params.optionalFlowAccepted && body.optional) {
        body.optionalActive = true
        enforceCompositeContinuationMandatory(body)
      }
      insertedNodes.push(body)
    }
    insertedNodes.push(...buildFollowUpNodes(int, normalizedFollowUps, node.id, flowPlayer, context.state, actionContext))
    const continuationParentHostNodeId = params.phase === 'before'
      ? params.beforeHostNodeId
      : node.continuationParentHostNodeId
    if (params.phase === 'before') {
      const host = params.beforeHostNodeId
        ? int.tree.findNodeById(params.beforeHostNodeId)
        : undefined
      const inherited = host instanceof ActionNode
        ? getSuppressedBeforeListenerIds(host.actionContext)
        : []
      insertedNodes.forEach((insertedNode) =>
        stampSuppressedBeforeListeners(insertedNode, [...inherited, params.listenerId]))
    }
    if (continuationParentHostNodeId) {
      insertedNodes.forEach((insertedNode) =>
        stampContinuationParentHost(insertedNode, continuationParentHostNodeId))
    }
    if (node.mandatory === true || params.mandatory === true) {
      insertedNodes.forEach(enforceCompositeContinuationMandatory)
    }
    if (insertedNodes.length > 0) {
      insertedNodes.forEach(inserted => inheritPrimaryBody(node, inserted))
      int.tree.insertAfter(node.id, insertedNodes)
    }
  }
  node.resolve(result ?? {})
  return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
}

const executeDeferredHostAction = (
  int: EngineInternals,
  context: EngineContext,
  node: ActionNode,
): EngineStepResult => {
  let result = node.deferredHostResult
  if (!result) return { type: 'blocked', nodeId: node.id, actionId: node.actionId }
  const blockedResult = blockingBeforeHostChildResult(int, node)
  if (blockedResult) {
    if (node.mandatory) return { type: 'blocked', nodeId: node.id, actionId: node.actionId, mandatory: true }
    recordDeferredHostResult(int, node, blockedResult)
    node.resolve(blockedResult)
    commitIfEngineComplete(int, context, blockedResult)
    return { type: 'ok', nodeId: node.id, actionId: node.actionId, sourceCard: node.sourceCard, result: blockedResult }
  }
  const executionContext = nodeExecutionContext(int, context, node)
  const action = int.registry.get(node.actionId)
  let completedEvents: GameEvent[] | undefined
  if (result.type === 'ok' && action?.completeInternalChildren && !node.deferredHostCommitCompleted) {
    const eventFrame = int.events.beginFrame({
      actorPlayerId: executionContext.player.id,
      sourceActionId: node.actionId,
      sourceCardId: executionContext.sourceCard,
    })
    const eventBuffer = createBufferedEventSink()
    result = action.completeInternalChildren(
      {
        ...executionContext,
        eventSink: eventBuffer.sink,
      },
      result,
      int.internalChildResults.get(node.internalHostNodeId ?? node.id) ?? {},
    )
    eventBuffer.flushTo(eventFrame.sink)
    ensureEventState(context.state)
    completedEvents = eventFrame.complete(context.state)
    recordOwnActionEvents(node, completedEvents)
    recordEventLogDerivation(int, completedEvents, result)
    node.deferredHostTriggerSnapshot = createTriggerSnapshot(context.state)
  }
  if (result.type === 'ok' && !node.deferredHostCommitCompleted) {
    const afterHostCommitNodes = buildInternalActionChildNodes(
      int,
      node.internalHostNodeId ?? node.id,
      node.deferredAfterHostCommitChildren,
      executionContext.player.id,
    )
    if (afterHostCommitNodes.length > 0) {
      afterHostCommitNodes.forEach(enforceCompositeContinuationMandatory)
      const continuationNode = buildDeferredHostContinuationNode(int, node, result)
      node.resolve(result)
      int.tree.insertAfter(node.id, [...afterHostCommitNodes, continuationNode])
      return { type: 'ok', nodeId: node.id, actionId: node.actionId, sourceCard: executionContext.sourceCard, result }
    }
  }
  const eventReadContext = node.deferredHostTransactionEvents
    ? deferredHostEventReadContext(int, node)
    : completedEvents
      ? currentEventReadContext(int, completedEvents)
      : currentEventReadContext(int, node.deferredHostActionEvents)
  const triggerSnapshot =
    node.deferredHostTriggerSnapshot ?? createTriggerSnapshot(context.state)
  node.deferredHostTriggerSnapshot = triggerSnapshot
  captureSpaceUseEvents(int, node, result, eventReadContext.actionEvents)
  const immediatePhase = int.hooks.immediatelyAfter(
    { ...executionContext, ...eventReadContext, actionId: node.actionId },
    result,
    node.deferredHostChoice,
  )
  const afterPhase = int.hooks.after(
    { ...executionContext, ...eventReadContext, actionId: node.actionId },
    result,
    node.deferredHostChoice,
  )
  const allActionHookResults = [
    ...immediatePhase.actionHookResults,
    ...afterPhase.actionHookResults,
  ]
  const hookFlows = allActionHookResults
    .map((entry) => entry.flow
      ? applyDefaultSourceCardToFlow(entry.flow, entry.sourceCard)
      : null)
    .filter((flow) => flow)
    .map((flow) => buildOwnedFlowNode(int, flow as ActionFlow, context.player.id, executionContext.actionContext))
  const followUps = allActionHookResults
    .flatMap((entry) =>
      (entry.followUpActions ?? []).map((followUp) =>
        normalizeFollowUpAction(followUp, entry.sourceCard),
      ),
    )
    .filter((action) => action)
  const proceedBaseEvent = {
    ...buildListenerEvent(executionContext, { result, choice: node.deferredHostChoice }),
    ownActionEvents: node.ownActionEvents,
  }
  const trailingTransactionEvents = result.type === 'flow' ? undefined : eventReadContext.transactionEvents
  const trailingActionEvents = result.type === 'flow' ? undefined : eventReadContext.actionEvents
  const trailingActionEventStartIndex = result.type === 'flow'
    ? int.events.currentTransactionEvents().length
    : undefined
  const trailingPreservedEvents = result.type === 'flow' ? eventReadContext : undefined
  const immediateActivateNodes = buildPhaseTrailingNodes(
    int,
    immediatePhase.matchedListeners,
    'immediatelyAfter',
    node.actionId,
    context.state,
    proceedBaseEvent,
    executionContext.player.id,
    trailingTransactionEvents,
    trailingActionEvents,
    trailingActionEventStartIndex,
    triggerSnapshot,
    trailingPreservedEvents,
  )
  const afterActivateNodes = buildPhaseTrailingNodes(
    int,
    afterPhase.matchedListeners,
    'after',
    node.actionId,
    context.state,
    proceedBaseEvent,
    executionContext.player.id,
    trailingTransactionEvents,
    trailingActionEvents,
    trailingActionEventStartIndex,
    triggerSnapshot,
    trailingPreservedEvents,
  )
  const afterHostNodes = buildInternalActionChildNodes(
    int,
    node.internalHostNodeId ?? node.id,
    node.deferredAfterHostChildren,
    executionContext.player.id,
  )
  const trailingHookNodes = [
    ...buildFollowUpNodes(int, followUps, node.id, context.player, context.state, executionContext.actionContext),
    ...immediateActivateNodes,
    ...afterActivateNodes,
    ...afterHostNodes,
  ]
  const leadingNodes = [
    ...hookFlows,
  ]
  if (node.continuationParentHostNodeId) {
    [...leadingNodes, ...trailingHookNodes].forEach((insertedNode) =>
      stampContinuationParentHost(insertedNode, node.continuationParentHostNodeId!))
  }
  if (result.type === 'flow') {
    const flowNode = buildOwnedFlowNode(int, inheritSpaceEffectSource(result.flow, executionContext.actionContext), context.player.id, executionContext.actionContext)
    inheritPrimaryBody(node, flowNode)
    if (node.continuationParentHostNodeId) {
      stampContinuationParentHost(flowNode, node.continuationParentHostNodeId)
    }
    if (trailingHookNodes.length > 0) {
      int.tree.insertAfter(node.id, trailingHookNodes)
    }
    int.tree.insertAfter(node.id, [flowNode])
    if (leadingNodes.length > 0) {
      int.tree.insertAfter(node.id, leadingNodes)
    }
  } else {
    const allInsertNodes = [...leadingNodes, ...trailingHookNodes]
    if (allInsertNodes.length > 0) {
      int.tree.insertAfter(node.id, allInsertNodes)
    }
  }
  recordDeferredHostResult(int, node, result)
  node.resolve(result)
  commitIfEngineComplete(int, context, result)
  return { type: 'ok', nodeId: node.id, actionId: node.actionId, sourceCard: executionContext.sourceCard, result }
}

const requotePendingPayment = (
  int: EngineInternals,
  context: EngineContext,
  payment: ActionNode,
  pending: PendingEnvelope,
): boolean => {
  const host = int.tree.allNodes().find((node): node is ActionNode => node instanceof ActionNode
    && node.deferredHostResult !== undefined && node.internalHostNodeId === payment.internalHostNodeId)
  const action = host && int.registry.get(host.actionId)
  if (!action?.committedChoice || !action.resolveChoice || host?.deferredHostResult?.type !== 'ok') return true
  const executionContext = { ...nodeExecutionContext(int, context, host), ...deferredHostEventReadContext(int, host) }
  const choice = action.committedChoice(executionContext, host.deferredHostResult)
  if (choice === undefined) return false
  executionContext.params = { ...executionContext.params, selectedOption: choice }
  applyComputeCostResults(executionContext, int.hooks.computeCosts({ ...executionContext, actionId: host.actionId }))
  const result = withInjectedAnytimeResultFlag(
    action.resolveChoice({ ...executionContext, eventSink: createBufferedEventSink().sink }, choice), executionContext.actionContext)
  const children = result.type === 'ok' ? result.internalChildren : undefined
  const quote = children?.beforeHostListeners?.find(child => child.resultKey === payment.internalResultKey)
  if (!children || !quote) return false
  payment.params = quote.params
  payment.setPending({ ...pending, contextSnapshot: { ...(pending.contextSnapshot as InteractionContextSnapshot | undefined), params: quote.params } })
  host.deferredHostResult = result
  host.deferredAfterHostCommitChildren = children.afterHostCommitListeners
  host.deferredAfterHostChildren = children.afterHostListeners
  return true
}

const branchOptions = (int: EngineInternals, context: EngineContext, node: OrNode | XorNode) => {
  const availableActions = node.children
    .filter((child) => child.getState() !== 'resolved')
    .map((child) => ({
      nodeId: child.id,
      node: int.tree.findNodeById(child.id) ?? child,
      actionNode: findActionNode(child),
    }))
    .filter((entry) => entry.actionNode !== null) as {
    nodeId: string
    node: EngineNode
    actionNode: ActionNode
  }[]
  const replacementOriginalNodeId = node instanceof XorNode ? node.replacementOriginalNodeId : undefined
  const options = availableActions
    .map((entry) => {
      const actionContext = actionContextForNode(entry.actionNode, int)
      const executionContext: ActionExecutionContext = {
        ...actionSpaceQueryContext(entry.actionNode),
        actionHooks: int.hooks.actionHooks,
        state: context.state,
        player: context.player,
        space: resolveExecutionSpace(context.state, context.space, actionContext),
        params: entry.actionNode.params,
        sourceCard: entry.actionNode.sourceCard,
        actionContext,
        emitPrivateEvent: context.emitPrivateEvent,
        reportProtectedObservation: context.reportProtectedObservation,
      }
      const action = int.registry.get(entry.actionNode.actionId)
      if (!action) throw new Error(`missing action definition: ${entry.actionNode.actionId}`)
      if (!canChooseBranch(int, executionContext, node, entry.node)) return null
      if (entry.nodeId === replacementOriginalNodeId) {
        return { value: entry.nodeId, labelKey: 'ui.interactionDoNotReplace' }
      }
      const baseLabel = getChoiceLabel(entry.node, int.registry)
      if (!baseLabel) return null
      const label = node instanceof XorNode && replacementOriginalNodeId
        ? { ...baseLabel, sourceCard: node.replacementSourceCards?.[entry.nodeId] }
        : getReplaceAwareChoiceLabel(
        entry.actionNode,
        { ...executionContext, ...currentEventReadContext(int) },
        baseLabel,
        action.nameKey,
        int.hooks,
        (flow, sc) => applyDefaultSourceCardToFlow(flow, sc),
      )
      const descriptionPreview = getNodeDescriptionPreview(entry.node, int.registry, executionContext)
      return {
        value: entry.nodeId,
        labelKey: label.labelKey,
        labelParams: label.labelParams,
        sourceCard: label.sourceCard ?? getNodeSourceCard(entry.node),
        effectPreview: firstDescriptionEffect(descriptionPreview),
        descriptionPreview,
        target: getNodeFarmTarget(entry.node, executionContext),
      }
    })
    .filter((option) => option !== null) as ActionChoiceOption[]
  if (node instanceof OrNode && node.canFinish()) {
    options.push({ value: '__done__', labelKey: 'ui.interactionFlowDone' })
  }
  const optionalHost = isInactiveOptionalHost(node)
  if (optionalHost && (options.length > 0 || node.getPending())) {
    options.push({ value: '__skip__', labelKey: 'ui.interactionOptionalSkip' })
  }
  return { options, optionalHost, replacementOriginalNodeId }
}

export const refreshPendingOptions = (
  int: EngineInternals,
  context: EngineContext,
  host: EngineNode,
): ActionChoiceOption[] | undefined => {
  if (host instanceof OrNode || host instanceof XorNode) return branchOptions(int, context, host).options
  const fee = optionalFee(host)
  if (fee) {
    const execution = nodeExecutionContext(int, context, fee)
    const doable = canStartNode(int, { ...execution, ...currentEventReadContext(int) }, host)
    return optionalActionOptions(int, host, fee, execution, doable)
  }
  if (!(host instanceof ActionNode)) return undefined
  const pending = host.getPending()
  const action = pending?.pendingActionId ? int.registry.get(pending.pendingActionId) : undefined
  if (!pending || !action) return undefined
  if (!action.getBaseChoiceOptions) return requotePendingPayment(int, context, host, pending) ? undefined : []
  const executionContext = buildChoiceExecutionContext(context, pending.contextSnapshot as InteractionContextSnapshot | undefined)
  executionContext.space = resolveExecutionSpace(context.state, context.space, executionContext.actionContext)
  const current = { ...executionContext, actionHooks: int.hooks.actionHooks, ...currentEventReadContext(int) }
  return action.chooseBeforeTriggers && !host.beforePhaseResolved
    ? startableTargets(int.hooks, current, action, id => int.registry.get(id))
    : affordableChoiceCandidates(int.hooks, current, action, action.id)
}

const canChooseBranch = (int: EngineInternals, context: EngineContext, menu: OrNode | XorNode, branch: EngineNode): boolean =>
  canStartNode(int, { ...context, ...currentEventReadContext(int) }, branch) ||
  (menu instanceof XorNode && branch.id === menu.replacementOriginalNodeId && branch.optional === true)

export const canDeclineBranches = (menu: OrNode | XorNode): boolean =>
  isInactiveOptionalHost(menu) || (menu instanceof OrNode && menu.canFinish())

export const canStillStart = (int: EngineInternals, context: EngineContext, host: EngineNode): boolean => {
  if (host instanceof OrNode || host instanceof XorNode) {
    return canDeclineBranches(host) ||
      host.children.some(branch => branch.getState() !== 'resolved' && canChooseBranch(int, context, host, branch))
  }
  if (!(host instanceof ActionNode)) return true
  const request = host.getPending()?.request
  const placesTiles = request?.kind === 'farm-select' && !(request.farm.farmType === 'sow' && request.farm.minSelections === 0)
  if (host.bodyStarted && !placesTiles) return true
  const { actionId, sourceCard } = host.resolvedReplacement ?? host
  const executionContext = nodeExecutionContext(int, context, host)
  return canActionContinueWithoutBeforeTriggers(int, {
    ...executionContext, ...currentEventReadContext(int), sourceCard: sourceCard ?? host.sourceCard,
    actionContext: { ...executionContext.actionContext, checkedReplaceAction: true },
  }, actionId)
}

const isStepSatisfied = (
  int: EngineInternals, node: ActionNode, context: ActionExecutionContext, action: ActionDefinition,
): boolean => {
  if (!action.isAlreadySatisfied) return false
  const hostId = continuationHostIdOf(node)
  const beforeEvents = int.tree.allNodes().flatMap(child =>
    child instanceof ActionNode && child.continuationParentHostNodeId === hostId ? child.ownActionEvents ?? [] : [])
  const transactionEvents = mergeContinuationEvents(beforeEvents, int.events.currentAndHeldEvents())
  return action.isAlreadySatisfied({ ...context, transactionEvents })
}

const lacksOnlyPayment = (int: EngineInternals, context: ActionExecutionContext, action: ActionDefinition): boolean =>
  action.costPreview?.isStructurallyPossible?.(context) === true
  && !isActionVetoedInFlowContext({ ...context, ...currentEventReadContext(int), actionHooks: int.hooks.actionHooks, actionId: action.id })

const canRunBeforePhase = (int: EngineInternals, context: ActionExecutionContext, action: ActionDefinition): boolean => {
  const current = { ...context, ...currentEventReadContext(int), actionHooks: int.hooks.actionHooks }
  return action.chooseBeforeTriggers
    ? startableTargets(int.hooks, current, action, id => int.registry.get(id)).length > 0
    : canStartBefore(action.id, current, id => int.registry.get(id))
}

export const outcomeOfContinue = (int: EngineInternals, context: EngineContext, host: EngineNode): 'starts' | 'completes' | 'blocks' => {
  if (canStillStart(int, context, host)) return 'starts'
  const action = host instanceof ActionNode ? int.registry.get(host.resolvedReplacement?.actionId ?? host.actionId) : undefined
  if (!(host instanceof ActionNode) || !action) return 'blocks'
  const executionContext = nodeExecutionContext(int, context, host)
  if (canRunBeforePhase(int, executionContext, action)) return 'starts'
  return host.mandatory === true && isStepSatisfied(int, host, executionContext, action) ? 'completes' : 'blocks'
}

export function engineProceed(
  int: EngineInternals,
  context: EngineContext,
): EngineStepResult {
  ensureEventState(context.state)
  int.events.ensureTransaction()
  preparePrimaryCompletions(int)
  const node = int.tree.nextUnresolved()
  if (!node) {
    commitOpenEventTransaction(int, context, { type: 'ok' })
    return { type: 'done' }
  }
  if (node instanceof SequenceNode && node.completionPhase) {
    executeCompletionPhase(int, node, context)
    return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
  }
  if (node.getPending() !== null) {
    const envelope = pendingEnvelopeFromHostNode(node)
    if (!envelope) return { type: 'blocked', nodeId: node.id }
    commitOpenEventTransaction(int, context, { type: 'ok' })
    int.pendingNodeIdRef.value = node.id
    return {
      type: 'choice',
      nodeId: node.id,
      choice: {
        promptKey: envelope.promptKey,
        promptParams: envelope.promptParams,
        options: pendingEnvelopeChoices(envelope),
      },
    }
  }
  if (isInactiveOptionalHost(node) && !(node instanceof OrNode) && !(node instanceof XorNode)) {
    return buildOptionalPrompt(int, context, node)
  }
  if (node instanceof OrNode || node instanceof XorNode) {
    const { options, optionalHost, replacementOriginalNodeId } = branchOptions(int, context, node)
    if (options.length === 0) {
      if (optionalHost) {
        resolveSubtree(node)
        return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
      }
      return { type: 'blocked', nodeId: node.id, mandatory: node.mandatory === true }
    }
    int.pendingNodeIdRef.value = node.id
    const compositeCtxSnapshot = {
      params: undefined,
      costs: undefined,
      sourceCard: resolveChoiceSourceCard(getNodeSourceCard(node), options),
      actionContext: undefined,
    }
    const compositePromptKey = optionalHost
      ? (node.optionalPromptKey ?? node.promptKey ?? 'ui.interactionFlowSelect')
      : (node.promptKey ?? 'ui.interactionFlowSelect')
    node.setPending({
      hostNodeId: node.id,
      request: { kind: 'choice', options, anytimeWindow: node.anytimeWindow,
        ...(replacementOriginalNodeId || (node.requiresExplicitChoice
          && (node instanceof XorNode || node.children.some(child => child.getState() !== 'resolved')))
          ? { requiresExplicitChoice: true } : {}) },
      choices: options,
      promptKey: compositePromptKey,
      promptParams: undefined,
      sourceCard: compositeCtxSnapshot.sourceCard,
      pendingActionId: undefined,
      ownerNodeId: null,
      contextSnapshot: compositeCtxSnapshot,
      effectiveOwnerPlayerId: node.ownerPlayerId,
    })
    node.emittedChoices = options
    node.emittedPromptKey = compositePromptKey
    node.emittedPromptParams = undefined
    node.emittedRequest = undefined
    node.pendingActionId = null
    node.pendingContextSnapshot = compositeCtxSnapshot
    return {
      type: 'choice',
      nodeId: node.id,
      choice: {
        promptKey: compositePromptKey,
        options,
      },
    }
  }
  if (node instanceof ParallelNode && node.mode === 'trigger-select') {
    const ctx = {
      resolveSubtree: (n: EngineNode) => resolveSubtree(n),
      emitChoice: () => {},
    }
    const stepResult = node.step(ctx)
    if (stepResult.kind === 'done') {
      if (node.getState() !== 'resolved') node.resolve()
      return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
    }
    if (stepResult.kind === 'continue') {
      return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
    }
    if (stepResult.kind === 'request') {
      const evaluation = evaluateTriggerSelect(
        node,
        { ...context, ...currentEventReadContext(int) },
        triggerSelectEvaluationOptions(int, context, node),
      )
      if (evaluation.options.length === 0 || evaluation.optionStates.every(entry => !entry.applicable || !entry.doable)) {
        node.resolveRemainingTriggerChildrenForPass()
        return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
      }
      const record = recordTriggerChild(evaluation.optionStates)
      if (record) {
        node.runOutsideSelection(record)
        return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
      }
      const autoChild = autoResolvedTriggerChild(node, evaluation.optionStates, context.state, context.player.id)
      if (autoChild) {
        node.autoSelectSoleInitialTrigger = false
        const child = node.chooseCard(autoChild.child.id)
        if (child?.optional === true) child.optionalActive = true
        return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
      }
      if (node.autoSelectSoleInitialTrigger) {
        node.autoSelectSoleInitialTrigger = false
        const applicable = evaluation.optionStates.filter(entry => entry.applicable)
        if (applicable.length === 1 && applicable[0]!.doable
          && (evaluation.optionStates.length === 1 || applicable[0]!.mandatory)) {
          node.chooseCard(applicable[0]!.child.id)
          return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
        }
      }
      const offer = evaluation.optionalOffer && previewOptionalTrigger(int, context, evaluation.optionalOffer)
      const options = offer ?? evaluation.options
      const promptKey = offer ? 'ui.interactionOptionalAction' : node.emittedPromptKey
      const request: InteractionRequest = offer
        ? { kind: 'choice', options }
        : stepResult.request.kind === 'select-trigger'
          ? { ...stepResult.request, options, anytimeWindow: node.anytimeWindow }
          : stepResult.request
      const contextSnapshot = triggerSelectContextSnapshot(context)
      node.setPending({
        hostNodeId: node.id,
        request,
        choices: options,
        promptKey,
        promptParams: undefined,
        ownerNodeId: null,
        contextSnapshot,
        sourceCard: offer?.[0]?.sourceCard,
        effectiveOwnerPlayerId: request.kind === 'select-trigger'
          ? request.ownerPlayerId || node.ownerPlayerId
          : node.ownerPlayerId,
      })
      node.emittedChoices = options
      node.emittedPromptKey = promptKey
      node.emittedPromptParams = undefined
      node.emittedRequest = request
      int.pendingNodeIdRef.value = node.id
      return {
        type: 'choice',
        nodeId: node.id,
        choice: {
          promptKey,
          options,
        },
      }
    }
    return { type: 'blocked', nodeId: node.id }
  }
  const leafCtx = {
    resolveSubtree: (n: EngineNode) => resolveSubtree(n),
    emitChoice: () => {},
  }
  const leafStep = node.step(leafCtx)
  if (leafStep.kind === 'done') {
    node.resolve()
    const result = { type: 'ok' } as const
    if (node instanceof SequenceNode && node.anytimeActionId && node.anytimeActivation) {
      const parent = int.tree.findParent(node.id)
      if (parent instanceof SequenceNode || parent instanceof ParallelNode) {
        const interrupted = parent.children[parent.children.indexOf(node) + 1]
        const pending = interrupted?.getPending()
        const action = pending?.pendingActionId ? int.registry.get(pending.pendingActionId) : undefined
        if (pending && (interrupted instanceof OrNode || interrupted instanceof XorNode ||
          optionalFee(interrupted) ||
          action?.projectInteractionRequest || action?.getBaseChoiceOptions)) {
          interrupted.setPending({ ...pending, refreshAfterAnytime: true })
        }
      }
      const sourceCard = node.anytimeSourceCard
      const eventFrame = int.events.beginFrame({ actorPlayerId: context.player.id, sourceActionId: 'anytime', sourceCardId: sourceCard })
      eventFrame.sink.emit<'anytime.completed'>({
        type: 'anytime.completed', anytimeActionId: node.anytimeActionId,
        activationId: node.anytimeActivation.id, turn: node.anytimeActivation.turn,
        ...(node.anytimeActivation.parentId ? { parentActivationId: node.anytimeActivation.parentId } : {}),
      })
      const completed = eventFrame.complete(context.state)
      recordEventLogDerivation(int, completed, result)
      const eventContext = currentEventReadContext(int, completed)
      const executionContext = { ...context, ...eventContext, sourceCard, actionId: 'anytime' }
      const after = int.hooks.after(executionContext, result)
      const hookFlows = after.actionHookResults.flatMap(entry => entry.flow
        ? [buildOwnedFlowNode(int, applyDefaultSourceCardToFlow(entry.flow, entry.sourceCard), context.player.id)] : [])
      const followUps = after.actionHookResults.flatMap(entry =>
        (entry.followUpActions ?? []).map(followUp => normalizeFollowUpAction(followUp, entry.sourceCard)))
      const listeners = buildPhaseTrailingNodes(int, after.matchedListeners, 'after', 'anytime',
        context.state, buildListenerEvent(executionContext, { result }), context.player.id,
        eventContext.transactionEvents, completed, undefined, createTriggerSnapshot(context.state))
      int.tree.insertAfter(node.id, [
        ...hookFlows, ...buildFollowUpNodes(int, followUps, node.id, context.player, context.state), ...listeners,
      ])
    }
    commitIfEngineComplete(int, context, result)
    return { type: 'ok', nodeId: node.id, result }
  }
  if (leafStep.kind === 'execute' && node instanceof ActionNode) {
    if (isActivateCardActionNode(node)) {
      return executeActivateCardAction(int, context, node)
    }
    if (node.deferredHostResult) {
      return executeDeferredHostAction(int, context, node)
    }
    const actionContext = actionContextForNode(node, int)
    const replaceResult = node.resolvedReplacement
      ? { ...node.resolvedReplacement, alternatives: node.resolvedReplacement.deferredAlternatives ?? [] }
      : int.hooks.applyComputeReplace({
      ...context,
      ...actionSpaceQueryContext(node),
      ...currentEventReadContext(int),
      space: resolveExecutionSpace(context.state, context.space, actionContext),
      params: node.params,
      sourceCard: node.sourceCard,
      actionContext,
      actionId: node.actionId,
    })
    const replacedActionId = replaceResult.actionId
    const replaceSourceCard = replaceResult.sourceCard ?? node.sourceCard
    const replacementNode = buildReplacementChoiceNode(int, {
      ...context, ...currentEventReadContext(int),
    }, node, replaceResult)
    if (replacementNode) {
      inheritPrimaryBody(node, replacementNode)
      int.tree.insertAfter(node.id, [replacementNode])
      node.resolve({ type: 'ok' })
      return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
    }
    node.resolvedReplacement = { actionId: replacedActionId, sourceCard: replaceSourceCard }
    const action = int.registry.get(replacedActionId)
    if (!action) {
      throw new Error(`missing action definition: ${replacedActionId}`)
    }
    if (node.expandFlow && action.flow) {
      const flow = mergeContextIntoFlow(action.flow,
        {
          ...actionContext, checkedReplaceAction: false,
          ...(context.state.actionSpaces.some(space => space.id === replacedActionId)
            ? { purchaseActionCardId: replacedActionId } : {}),
        }, replaceSourceCard)
      const optionId = typeof actionContext?.optionId === 'string' ? actionContext.optionId : undefined
      const expanded = stampOwner(buildFlowNode(int, flow, context.player.id,
        optionId, node.expandFlowIdStyle), context.player.id)
      inheritPrimaryBody(node, expanded)
      inheritContinuationHost(node, expanded)
      if (node.mandatory) enforceCompositeContinuationMandatory(expanded)
      node.resolve({ type: 'ok' })
      int.tree.insertAfter(node.id, [expanded])
      return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
    }
    const executionContext: ActionExecutionContext = {
      ...actionSpaceQueryContext(node),
      actionHooks: int.hooks.actionHooks,
      state: context.state,
      player: context.player,
      space: resolveExecutionSpace(context.state, context.space, actionContext),
      params: node.params,
      sourceCard: replaceSourceCard,
      actionContext,
      emitPrivateEvent: context.emitPrivateEvent,
      reportProtectedObservation: context.reportProtectedObservation,
    }
    if (action.chooseBeforeTriggers && node.params?.selectedOption === undefined) {
      const options = startableTargets(int.hooks, { ...executionContext, ...currentEventReadContext(int) },
        action, id => int.registry.get(id))
      if (!options.length) {
        return { type: 'blocked', nodeId: node.id, actionId: replacedActionId, mandatory: node.mandatory }
      }
      if (options.length > 1) {
        const request: InteractionRequest = { kind: 'choice', options, anytimeWindow: node.anytimeWindow }
        applyInteractionRequest(int, {
          targetNode: node, hostNodeId: node.id, ownerNodeId: null,
          request, choiceOptions: options, promptKey: action.choicePromptKey,
          actionId: replacedActionId, params: node.params, costs: undefined,
          sourceCard: replaceSourceCard, actionContext,
        })
        copyInternalMetadataToPending(node)
        node.bodyStarted = true
        node.emittedRequest = request
        return { type: 'choice', nodeId: node.id, choice: { promptKey: action.choicePromptKey, options } }
      }
      node.params = { ...node.params, selectedOption: options[0]!.value }
      executionContext.params = node.params
    }
    const beforePhase = int.hooks.before({
      ...executionContext,
      ...currentEventReadContext(int),
      actionId: replacedActionId,
    })
    const beforeBaseEvent = buildListenerEvent(executionContext, {})
    const beforeActivateNodes = buildPhaseTrailingNodes(
      int,
      beforePhase.matchedListeners,
      'before',
      replacedActionId,
      context.state,
      beforeBaseEvent,
      executionContext.player.id,
    )
    if (beforeActivateNodes.length > 0 && !node.beforePhaseResolved) {
      node.beforePhaseResolved = true
      node.beforeAnytimeAvailable = true
      beforeActivateNodes.forEach((beforeNode) => stampBeforeHostNode(beforeNode, node.id))
      enforceCompositeContinuationMandatory(node)
      int.tree.insertBefore(node.id, beforeActivateNodes)
      return { type: 'ok', nodeId: node.id, result: { type: 'ok' } }
    }
    const doabilityEventReadContext = currentEventReadContext(int)
    const doabilityActionContext = { ...executionContext.actionContext, checkedReplaceAction: true }
    const doable = isActionDoableInFlowContext({
      ...executionContext, actionHooks: int.hooks.actionHooks, ...doabilityEventReadContext, actionId: replacedActionId, action,
      actionContext: { ...doabilityActionContext, skipBeforeTriggers: true },
      resolveAction: actionId => int.registry.get(actionId),
    })
    if (!doable) {
      if (node.mandatory === true && isStepSatisfied(int, node, executionContext, action)) {
        const continuedWithoutNewEvents = doabilityEventReadContext.transactionEvents.length === 0 &&
          int.events.currentAndHeldEvents().length > 0
        const declined = node.beforeAnytimeAvailable === false || continuedWithoutNewEvents
        if (!declined && lacksOnlyPayment(int, executionContext, action) && context.canUseAnytimeAction?.()) {
          if (replaceResult.alternatives.length) {
            node.resolvedReplacement = { ...node.resolvedReplacement, deferredAlternatives: replaceResult.alternatives }
          }
          return { type: 'blocked', nodeId: node.id, actionId: replacedActionId, mandatory: true, alreadySatisfied: true }
        }
        const result = { type: 'ok' as const }
        recordInternalChildResult(int, node, result)
        node.resolve(result)
        commitIfEngineComplete(int, context, result)
        return {
          type: 'ok',
          nodeId: node.id,
          actionId: replacedActionId,
          sourceCard: executionContext.sourceCard,
          result,
        }
      }
      return node.mandatory === true
        ? {
            type: 'blocked',
            nodeId: node.id,
            actionId: replacedActionId,
            mandatory: true,
          }
        : { type: 'blocked', nodeId: node.id, actionId: replacedActionId }
    }
    const costResults = int.hooks.computeCosts({
      ...executionContext,
      ...currentEventReadContext(int),
      actionId: replacedActionId,
    })
    applyComputeCostResults(executionContext, costResults)
    const eventFrame = int.events.beginFrame({
      actorPlayerId: executionContext.player.id,
      sourceActionId: replacedActionId,
      sourceCardId: executionContext.sourceCard,
    })
    const eventBuffer = createBufferedEventSink()
    const optInChoice = maybeBuildChoiceCandidates(int,
      { ...executionContext, ...currentEventReadContext(int) },
      action,
      replacedActionId,
      eventBuffer.sink,
    )
    node.bodyStarted = true
    node.beforeAnytimeAvailable = false
    const rawResult = optInChoice ?? action.execute({
      ...executionContext,
      completedTransactionEvents: currentEventReadContext(int).transactionEvents,
      eventSink: eventBuffer.sink,
    })
    const result = applyBeforeHostContributions(int, node,
      withInjectedAnytimeResultFlag(rawResult, executionContext.actionContext))
    let completedEvents: GameEvent[] = []
    if (result.type === 'fail') {
      eventFrame.rollback()
    } else {
      if (result.type !== 'request') {
        emitCardTriggered(int, eventFrame.sink, executionContext, replacedActionId, {
          replacement: Boolean(replaceResult.sourceCard && replaceResult.sourceCard !== node.sourceCard),
        })
      }
      eventBuffer.flushTo(eventFrame.sink)
      ensureEventState(context.state)
      completedEvents = eventFrame.complete(context.state)
      recordOwnActionEvents(node, completedEvents)
      recordEventLogDerivation(int, completedEvents, result)
    }
    if (result.type === 'fail') {
      if (node.mandatory) return { type: 'blocked', nodeId: node.id, actionId: replacedActionId, mandatory: true }
      int.events.rollbackTransaction()
      clearEventLogDerivations(int)
      recordInternalChildResult(int, node, result)
      node.resolve(result)
      return { type: 'ok', nodeId: node.id, actionId: replacedActionId, sourceCard: executionContext.sourceCard, result }
    }
    if (result.type === 'ok' && (
      result.internalChildren?.beforeHostListeners?.length ||
      result.internalChildren?.afterHostCommitListeners?.length
    )) {
      const beforeHostNodes = buildInternalActionChildNodes(
        int,
        node.id,
        result.internalChildren.beforeHostListeners,
        executionContext.player.id,
      )
      const deferredHostNode = buildDeferredHostNode(
        int,
        node,
        result,
        replacedActionId,
        executionContext,
        currentEventReadContext(int).transactionEvents,
        completedEvents,
      )
      node.resolve(result)
      int.tree.insertAfter(node.id, [...beforeHostNodes, deferredHostNode])
      return { type: 'ok', nodeId: node.id, actionId: replacedActionId, sourceCard: executionContext.sourceCard, result }
    }
    const eventReadContext = currentEventReadContext(int, completedEvents)
    const triggerSnapshot = result.type === 'ok'
      ? createTriggerSnapshot(context.state)
      : undefined
    if (result.type === 'request') {
      node.deferredHostTransactionEvents = [...eventReadContext.transactionEvents]
      node.deferredHostActionEvents = [...completedEvents]
      const contextWritePatch =
        result.extraData && typeof result.extraData === 'object'
          ? (result.extraData.actionContextWrite as Record<string, unknown> | undefined)
          : undefined
      let updatedRequest = appendComputeArgsOptions(action, result.request, () =>
        int.hooks.computeArgs({ ...executionContext, ...currentEventReadContext(int), actionId: replacedActionId }, result),
      )
      const choiceOptions = interactionRequestChoices(updatedRequest)
      if (node.optional !== true && node.anytimeWindow !== undefined) {
        updatedRequest = { ...updatedRequest, anytimeWindow: node.anytimeWindow }
      }
      applyInteractionRequest(int, {
        targetNode: node,
        hostNodeId: node.id,
        request: updatedRequest,
        promptKey: result.promptKey,
        promptParams: result.promptParams,
        choiceOptions,
        actionId: replacedActionId,
        ownerNodeId: null,
        params: executionContext.params,
        costs: executionContext.costs,
        costTrades: executionContext.costTrades,
        costBonuses: executionContext.costBonuses,
        paymentResourceProviders: executionContext.paymentResourceProviders,
        costAttribution: executionContext.costAttribution,
        sourceCard: executionContext.sourceCard ?? result.sourceCard,
        actionContext: executionContext.actionContext,
        contextWritePatch,
      })
      copyInternalMetadataToPending(node)
      node.emittedRequest = updatedRequest
      return {
        type: 'choice',
        nodeId: int.pendingNodeIdRef.value ?? node.id,
        choice: {
          promptKey: result.promptKey,
          promptParams: result.promptParams,
          options: choiceOptions,
        },
      }
    }
    const choice = node.selectedBranchChoice
    captureSpaceUseEvents(int, node, result, eventReadContext.actionEvents)
    const immediatePhase = int.hooks.immediatelyAfter(
      { ...executionContext, ...eventReadContext, actionId: replacedActionId, choice },
      result,
      choice,
    )
    const afterPhase = int.hooks.after(
      { ...executionContext, ...eventReadContext, actionId: replacedActionId, choice },
      result,
      choice,
    )
    const allActionHookResults = [
      ...immediatePhase.actionHookResults,
      ...afterPhase.actionHookResults,
    ]
    const hookFlows = allActionHookResults
      .map((entry) => entry.flow
        ? applyDefaultSourceCardToFlow(entry.flow, entry.sourceCard)
        : null)
      .filter((flow) => flow)
      .map((flow) => buildOwnedFlowNode(int, flow as ActionFlow, context.player.id, executionContext.actionContext))
    const followUps = allActionHookResults
      .flatMap((entry) =>
        (entry.followUpActions ?? []).map((followUp) =>
          normalizeFollowUpAction(followUp, entry.sourceCard),
        ),
      )
      .filter((action) => action)
    const proceedBaseEvent = {
      ...buildListenerEvent(executionContext, { result, choice }),
      ownActionEvents: node.ownActionEvents,
    }
    const trailingTransactionEvents = result.type === 'flow' ? undefined : eventReadContext.transactionEvents
    const trailingActionEvents = result.type === 'flow' ? undefined : eventReadContext.actionEvents
    const trailingActionEventStartIndex = result.type === 'flow'
      ? int.events.currentTransactionEvents().length
      : undefined
    const trailingPreservedEvents = result.type === 'flow' ? eventReadContext : undefined
    const immediateActivateNodes = buildPhaseTrailingNodes(
      int,
      immediatePhase.matchedListeners,
      'immediatelyAfter',
      replacedActionId,
      context.state,
      proceedBaseEvent,
      executionContext.player.id,
      trailingTransactionEvents,
      trailingActionEvents,
      trailingActionEventStartIndex,
      triggerSnapshot,
      trailingPreservedEvents,
    )
    const afterActivateNodes = buildPhaseTrailingNodes(
      int,
      afterPhase.matchedListeners,
      'after',
      replacedActionId,
      context.state,
      proceedBaseEvent,
      executionContext.player.id,
      trailingTransactionEvents,
      trailingActionEvents,
      trailingActionEventStartIndex,
      triggerSnapshot,
      trailingPreservedEvents,
    )
    const afterHostNodes = result.type === 'ok'
      ? buildInternalActionChildNodes(
          int,
          node.id,
          result.internalChildren?.afterHostListeners,
          executionContext.player.id,
        )
      : []
    const trailingHookNodes = [
      ...buildFollowUpNodes(int, followUps, node.id, context.player, context.state, executionContext.actionContext),
      ...immediateActivateNodes,
      ...afterActivateNodes,
      ...afterHostNodes,
    ]
    const leadingNodes = [
      ...hookFlows,
    ]
    if (node.continuationParentHostNodeId) {
      [...leadingNodes, ...trailingHookNodes].forEach((insertedNode) =>
        stampContinuationParentHost(insertedNode, node.continuationParentHostNodeId!))
    }
    if (result.type === 'flow') {
      const committedFlow = node.actionContext?.commitOnTriggerSelection === true
        ? { ...result.flow, optional: undefined }
        : result.flow
      const flowNode = buildOwnedFlowNode(int, inheritSpaceEffectSource(committedFlow, executionContext.actionContext), context.player.id, executionContext.actionContext)
      inheritPrimaryBody(node, flowNode)
      if (node.mandatory === true) {
        enforceCompositeContinuationMandatory(flowNode)
      }
      if (node.continuationParentHostNodeId) {
        stampContinuationParentHost(flowNode, node.continuationParentHostNodeId)
      }
      if (trailingHookNodes.length > 0) {
        int.tree.insertAfter(node.id, trailingHookNodes)
      }
      int.tree.insertAfter(node.id, [flowNode])
      if (leadingNodes.length > 0) {
        int.tree.insertAfter(node.id, leadingNodes)
      }
    } else {
      const allInsertNodes = [...leadingNodes, ...trailingHookNodes]
      if (allInsertNodes.length > 0) {
        int.tree.insertAfter(node.id, allInsertNodes)
      }
    }
    recordInternalChildResult(int, node, result)
    node.resolve(result)
    commitIfEngineComplete(int, context, result)
    return { type: 'ok', nodeId: node.id, actionId: replacedActionId, sourceCard: executionContext.sourceCard, result }
  }
  return { type: 'blocked', nodeId: node.id }
}
