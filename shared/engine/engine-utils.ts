import type { MoorActionContext } from '../moor/completion-types'
import { requireActionHookRegistry } from '../actions/hooks'
import { resolveActionTargetPlayer } from '../actions/helpers/target-player'
import { evaluateFlowDoable, isActionDoableInFlowContext, type FlowDoableContext } from '../actions/flow'
import { previewActivateCardEffectChild } from './trigger-select'
import type {
  ActionDefinition,
  ChoiceEffectPreview,
  ChoiceFarmTarget,
  ActionExecutionContext,
  ActionExecutionResult,
  ActionFlow,
  PlayerState,
  ActionChoiceOption,
  ChoiceDescriptionPreview,
  InteractionRequest,
  Resource,
} from '../contract/types'
import type { EventSink } from '../contract/events'
import type { GameEvent } from '../contract/events'
import type { PromptKey } from '../contract/prompt-keys'
import type { FollowUpAction, ActionHookContext, ActionHookPhase, ActionHookResult } from '../actions/hooks'
import {
  ActionNode,
  OrNode,
  ParallelNode,
  SequenceNode,
  XorNode,
} from './nodes'
import { attachChoiceLabel, buildReplaceChoiceFlow, resolveChoiceSourceCard } from './nodes/interaction-helpers'
import { HookDispatcher, type ComputeReplaceResult } from './dispatcher'
import type { EngineNode } from './types'
import type { PendingCursor, PendingEnvelope, PendingSyntheticKind, PendingView } from './types'
import type { EngineInternals } from './engine-internals'
import type { ActionRegistry } from './registry'
import { applyCardStorageOperation, cardStorageAffectsScore, readCardStorageOperation } from '../actions/card-storage'
import { bonusVpAmount } from '../actions/effects/bonus-vp'
import { getLogicalFields } from '../cards/helpers/card-field'
import { getPlayOrderIndex, planListenerOwnerGroups } from './matched-trigger'
import { wrapSpaceUse } from './space-use-nodes'
import { wrapPrimaryBody } from './primary-body-nodes'
import { actionSpaceQueryContext } from './space-use-nodes'
import type { MatchedCardListener } from '../cards/card-listeners'
import type { TriggerSnapshot } from '../cards/helpers/trigger-snapshot'
import type { GameState } from '../contract/types'
import {
  ACTIVATE_CARD_ACTION_ID,
  isActivateCardActionNode,
  type ActivateCardActionNode,
  type ActivateCardActionParams,
} from './activation-action'
import { applyComputeCostResults } from './compute-cost-results'
import { pendingEnvelopeChoices } from './pending-validation'
import { findPlayerById } from '../domain/player'
import {
  INJECTED_ANYTIME_ACTION_CONTEXT_KEY,
  isInjectedAnytimeActionContext,
  suppressBeforeListeners,
  tagInjectedAnytimeFlow,
} from './action-context-flags'

/**
 * S4c PR5 — module-private utilities extracted from `Engine`. Each function
 * accepts an `EngineInternals` snapshot (`int`) instead of `this` access, so
 * `Engine.proceed` / `Engine.resolveChoice` (and the public class) can stay
 * lean. Mutable primitive state (`counterRef.value`, `pendingNodeIdRef.value`)
 * is boxed so updates propagate back to the Engine instance.
 *
 * Not exported from the package barrel — see `shared/engine/index.ts`.
 */

export function parseFollowUpAction(
  followUp: FollowUpAction,
): { actionId: string; sourceCard?: string } {
  if (typeof followUp === 'string') {
    return { actionId: followUp }
  }
  return followUp
}

export function applyDefaultSourceCardToFlow(
  flow: ActionFlow,
  sourceCard?: string,
): ActionFlow {
  if (!sourceCard) return flow
  if (flow.type === 'leaf') {
    return flow.sourceCard ? flow : { ...flow, sourceCard }
  }
  return {
    ...flow,
    children: flow.children.map((child) => applyDefaultSourceCardToFlow(child, sourceCard)),
  }
}

export function normalizeFollowUpAction(
  followUp: FollowUpAction,
  sourceCard?: string,
): FollowUpAction {
  if (!sourceCard) return followUp
  if (typeof followUp === 'string') {
    return { actionId: followUp, sourceCard }
  }
  return followUp.sourceCard ? followUp : { ...followUp, sourceCard }
}

export function buildFollowUpNodes(
  int: EngineInternals,
  followUps: FollowUpAction[],
  baseId: string,
  player: PlayerState,
  state?: GameState,
  actionContext?: Record<string, unknown>,
): EngineNode[] {
  return followUps
    .filter((followUp) => followUp)
    .map((followUp, index) => {
      const { actionId, sourceCard } = parseFollowUpAction(followUp)
      if (sourceCard && state) {
        const frame = int.events.beginFrame({
          actorPlayerId: player.id,
          sourceCardId: sourceCard,
        })
        frame.sink.emit<'action.granted'>({
          type: 'action.granted',
          playerId: player.id,
          actionId,
          cardId: sourceCard,
        })
        frame.complete(state)
      }
      const node = new ActionNode(`chain-${baseId}-${index}`, actionId, sourceCard)
      if (isInjectedAnytimeActionContext(actionContext)) {
        node.actionContext = { [INJECTED_ANYTIME_ACTION_CONTEXT_KEY]: true }
      }
      node.ownerPlayerId = player.id
      return node
    })
}

export function getNodeChildren(node: EngineNode): EngineNode[] {
  if (
    node instanceof SequenceNode ||
    node instanceof ParallelNode ||
    node instanceof OrNode ||
    node instanceof XorNode
  ) {
    return node.children
  }
  return []
}

const collectActionNodes = (node: EngineNode): ActionNode[] => {
  if (node instanceof ActionNode) return [node]
  return getNodeChildren(node).flatMap((child) => collectActionNodes(child))
}

export function enforceSelectedTargetMandatory(node: EngineNode): void {
  enforceCompositeContinuationMandatory(node)
}

export function enforceCompositeContinuationMandatory(node: EngineNode): void {
  node.mandatory = true
  getNodeChildren(node).forEach(enforceCompositeContinuationMandatory)
}

export function stampOwner(node: EngineNode, ownerPlayerId: string): EngineNode {
  node.ownerPlayerId ??= ownerPlayerId
  for (const child of getNodeChildren(node)) {
    stampOwner(child, ownerPlayerId)
  }
  return node
}

function unanimousActionOwner(node: EngineNode): string | undefined {
  const owners = new Set<string>()
  let sawUnownedAction = false
  const visit = (entry: EngineNode) => {
    if (entry instanceof ActionNode) {
      if (entry.ownerPlayerId) owners.add(entry.ownerPlayerId)
      else sawUnownedAction = true
      return
    }
    for (const child of getNodeChildren(entry)) visit(child)
  }
  visit(node)
  if (sawUnownedAction || owners.size !== 1) return undefined
  return [...owners][0]
}

export function markOptional<T extends EngineNode>(
  node: T,
  promptKey?: PromptKey,
): T {
  node.optional = true
  node.optionalActive = false
  if (promptKey !== undefined) node.optionalPromptKey = promptKey
  node.ownerPlayerId ??= unanimousActionOwner(node)
  return node
}

function copySharedNodeMetadata(source: EngineNode, target: EngineNode): EngineNode {
  target.ownerPlayerId = source.ownerPlayerId
  target.primaryBodyId = source.primaryBodyId
  target.reactionPhase = source.reactionPhase
  target.completionBarrier = source.completionBarrier
  target.optional = source.optional
  target.optionalActive = source.optionalActive
  target.optionalPromptKey = source.optionalPromptKey
  target.anytimeWindow = source.anytimeWindow
  target.requiresExplicitChoice = source.requiresExplicitChoice
  target.mandatory = source.mandatory
  target.beforeAnytimeAvailable = source.beforeAnytimeAvailable
  const pending = source.getPending()
  if (pending) target.setPending(pending)
  return target
}

export function effectiveOwnerPlayerId(
  int: EngineInternals,
  nodeId: string,
  frameOwnerPlayerId?: string,
): string | undefined {
  let node = int.tree.findNodeById(nodeId)
  while (node) {
    if (node.ownerPlayerId) return node.ownerPlayerId
    node = int.tree.findParent(node.id)
  }
  return frameOwnerPlayerId
}

export function findActionNode(node: EngineNode): ActionNode | null {
  if (node instanceof ActionNode) return node
  if ('children' in node) {
    const composite = node as { children: EngineNode[] }
    for (const child of composite.children) {
      const found = findActionNode(child)
      if (found) return found
    }
  }
  return null
}

export function setEngineBlockedPending(int: EngineInternals, nodeId: string, actionId: string): boolean {
  const node = int.tree.findNodeById(nodeId)
  if (!node) return false
  node.setPending({
    hostNodeId: node.id,
    request: { kind: 'engine-blocked', actionId },
    choices: [],
    promptKey: 'ui.interactionEngineBlocked',
    pendingActionId: actionId,
    ownerNodeId: null,
  })
  int.pendingNodeIdRef.value = node.id
  return true
}

export function canStartNode(int: EngineInternals, context: FlowDoableContext, node: EngineNode): boolean {
  context = { ...context, actionHooks: int.hooks.actionHooks }
  const player = context.state.players.find((entry) => entry.id === node.ownerPlayerId) ?? context.player
  if (node instanceof ActionNode) {
    const actionId = node.resolvedReplacement?.actionId ?? node.actionId
    const action = int.registry.getRequired(actionId)
    if (actionId === 'activate-card-effect') {
      const preview = previewActivateCardEffectChild(node, { ...context, player })
      if (!preview.result) return false
      return preview.result.flow ? evaluateFlowDoable({ ...preview.result.flow, optional: false }, {
        ...context, state: preview.previewState, player: preview.previewPlayer,
      }, id => int.registry.getRequired(id)) : preview.result.doable === true
    }
    const actionContext: Record<string, unknown> = {
      ...node.actionContext,
      ...(node.resolvedReplacement ? { checkedReplaceAction: true } : {}),
      ...(node.beforePhaseResolved || context.actionContext?.skipBeforeTriggers === true ? { skipBeforeTriggers: true } : {}),
    }
    const targetSpaceId = actionContext?.targetSpaceId
    const space = context.state.actionSpaces.find((entry) => entry.id === targetSpaceId)
      ?? (node.actionSpaceUse ? context.state.actionSpaces.find(entry => entry.id === node.actionId) : undefined)
      ?? context.space
    return isActionDoableInFlowContext({
      ...context, ...actionSpaceQueryContext(node, actionId), actionId, action, player, space,
      params: node.params, sourceCard: node.resolvedReplacement?.sourceCard ?? node.sourceCard, actionContext,
      resolveAction: (actionId) => int.registry.getRequired(actionId),
    })
  }
  const children = getNodeChildren(node).filter((child) => child.getState() !== 'resolved')
  if (node instanceof OrNode || node instanceof XorNode) {
    if (node.selectedChildId) {
      const selected = children.find((child) => child.id === node.selectedChildId)
      return !selected || canStartNode(int, { ...context, player }, selected)
    }
    return children.some((child) => canStartNode(int, { ...context, player }, child))
  }
  return children.length === 0 || children[0]!.optional === true || canStartNode(int, { ...context, player }, children[0]!)
}

export function buildPhaseTrailingNodes(
  int: EngineInternals,
  matchedListeners: MatchedCardListener[],
  phase: ActionHookPhase,
  actionId: string,
  state: GameState,
  baseEvent: Record<string, unknown>,
  triggerPlayerId?: string,
  transactionEvents?: readonly GameEvent[],
  actionEvents?: readonly GameEvent[],
  actionEventStartIndex?: number,
  triggerSnapshot?: TriggerSnapshot,
  preservedEvents?: { transactionEvents: readonly GameEvent[]; actionEvents?: readonly GameEvent[] },
  moorAction?: MoorActionContext,
): EngineNode[] {
  if (matchedListeners.length === 0) return []

  const activeId = state.players[state.currentPlayerIndex]?.id
  const effectiveTriggerPlayerId = triggerPlayerId ?? activeId
  const eventSourceCard =
    typeof baseEvent.sourceCard === 'string' && baseEvent.sourceCard.length > 0
      ? baseEvent.sourceCard
      : undefined
  const groups = planListenerOwnerGroups(matchedListeners, state, effectiveTriggerPlayerId)
  return groups.map(({ ownerPlayerId, listeners }) => {
    const group = listeners.map((ml): ActivateCardActionNode => {
      const nodeId = `activate-${phase}-${actionId}-${int.counterRef.value++}`
      const cardId = ml.cardId || eventSourceCard || ''
      const params: ActivateCardActionParams = {
        listenerId: ml.registration.id,
        cardId,
        phase,
        actionId,
        event: baseEvent,
        triggerPlayerId: effectiveTriggerPlayerId,
        ownerPlayerId: ml.ownerPlayerId,
        ownerCardZone: ml.ownerCardZone,
        mandatory: ml.registration.mandatory === true,
        countCardUse:
          typeof baseEvent.countCardUse === 'boolean' ? baseEvent.countCardUse : undefined,
        transactionEvents: transactionEvents ? [...transactionEvents] : undefined,
        actionEvents: actionEvents ? [...actionEvents] : undefined,
        actionEventStartIndex,
        preservedTransactionEvents: preservedEvents ? [...preservedEvents.transactionEvents] : undefined,
        preservedActionEvents: preservedEvents?.actionEvents ? [...preservedEvents.actionEvents] : undefined,
        triggerSnapshot,
        moorAction,
      }
      const node = new ActionNode(
        nodeId,
        ACTIVATE_CARD_ACTION_ID,
        cardId,
        params,
      )
      if (ml.ownerPlayerId) node.ownerPlayerId = ml.ownerPlayerId
      return node as ActivateCardActionNode
    })

    if (group.length === 1) {
      if (phase === 'immediatelyAfter' || phase === 'after') group[0]!.reactionPhase = phase
      return group[0]!
    }
    const ptn = new ParallelNode(
      `parallel-trigger-${phase}-${actionId}-${ownerPlayerId ?? 'global'}-${int.counterRef.value++}`,
      group,
    )
    ptn.mode = 'trigger-select'
    ptn.triggerOwnerPlayerId = ownerPlayerId
    ptn.ownerPlayerId = ownerPlayerId
    ptn.triggerChildren = group.map((child) => ({
      nodeId: child.id,
      cardId: child.params.cardId || child.sourceCard || child.params.listenerId,
      listenerId: child.params.listenerId,
      mandatory: child.params.mandatory === true,
    }))
    if (phase === 'immediatelyAfter' || phase === 'after') ptn.reactionPhase = phase
    return ptn
  })
}

export function combineTrailingReactions(int: EngineInternals, nodes: EngineNode[], state: GameState, triggerPlayerId: string): EngineNode[] {
  const children = nodes.flatMap(node => node instanceof ParallelNode && node.mode === 'trigger-select' ? node.children : [node])
  const activations = children.filter(isActivateCardActionNode)
  if (activations.length !== children.length) return nodes
  const ownerOrder = (node: ActivateCardActionNode) => !node.params.ownerPlayerId ? -1
    : node.params.ownerPlayerId === triggerPlayerId ? 0
      : state.players.findIndex(player => player.id === node.params.ownerPlayerId) + 1
  activations.sort((a, b) => ownerOrder(a) - ownerOrder(b)
    || getPlayOrderIndex(state.players.find(player => player.id === a.params.ownerPlayerId) ?? state.players.find(player => player.id === triggerPlayerId)!, a.params.cardId)
      - getPlayOrderIndex(state.players.find(player => player.id === b.params.ownerPlayerId) ?? state.players.find(player => player.id === triggerPlayerId)!, b.params.cardId))
  const result: EngineNode[] = []
  for (const child of activations) {
    const owner = child.params.ownerPlayerId || triggerPlayerId
    const last = result.at(-1)
    if (last instanceof ParallelNode && last.triggerOwnerPlayerId === owner) {
      last.children.push(child)
      last.triggerChildren.push({ nodeId: child.id, cardId: child.params.cardId, listenerId: child.params.listenerId, mandatory: child.params.mandatory === true })
    } else {
      const parallel = new ParallelNode(`space-reactions-${int.counterRef.value++}`, [child])
      parallel.mode = 'trigger-select'
      parallel.triggerOwnerPlayerId = owner
      parallel.ownerPlayerId = owner
      parallel.triggerChildren = [{ nodeId: child.id, cardId: child.params.cardId, listenerId: child.params.listenerId, mandatory: child.params.mandatory === true }]
      result.push(parallel)
    }
  }
  return result.map(node => node instanceof ParallelNode && node.children.length === 1 ? node.children[0]! : node)
}

export function stampContinuationParentHost(node: EngineNode, hostNodeId: string): void {
  if (node instanceof ActionNode) node.continuationParentHostNodeId = hostNodeId
  for (const child of getNodeChildren(node)) stampContinuationParentHost(child, hostNodeId)
}

export function applyBeforeHostContributions(
  int: EngineInternals,
  node: ActionNode | undefined,
  result: ActionExecutionResult,
): ActionExecutionResult {
  if (result.type !== 'ok' || !result.beforeHostContributions?.length) return result
  const host = node?.continuationParentHostNodeId
    ? int.tree.findNodeById(node.continuationParentHostNodeId)
    : undefined
  if (!(host instanceof ActionNode) || host.bodyStarted) {
    return { type: 'fail', errorKey: 'log.actionFail' }
  }
  for (const { key, sourceCard, value } of result.beforeHostContributions) {
    const previous = host.actionContext?.[key]
    const contributions = previous && typeof previous === 'object' && !Array.isArray(previous)
      ? previous : {}
    host.actionContext = {
      ...host.actionContext,
      [key]: { ...contributions, [sourceCard]: value },
    }
  }
  return result
}

export function stampBeforeHostNode(node: EngineNode, hostNodeId: string): void {
  if (isActivateCardActionNode(node)) node.params.beforeHostNodeId = hostNodeId
  for (const child of getNodeChildren(node)) stampBeforeHostNode(child, hostNodeId)
}

export function stampSuppressedBeforeListeners(
  node: EngineNode,
  listenerIds: readonly string[],
): void {
  if (node instanceof ActionNode) {
    node.actionContext = suppressBeforeListeners(node.actionContext, listenerIds)
  }
  for (const child of getNodeChildren(node)) stampSuppressedBeforeListeners(child, listenerIds)
}

export function cloneNode(int: EngineInternals, node: EngineNode): EngineNode {
  if (node instanceof ActionNode) {
    const clone = new ActionNode(
      `${node.id}-clone-${int.counterRef.value++}`,
      node.actionId,
      node.sourceCard,
      node.params,
      node.choiceLabelKey,
      node.choiceLabelParams,
      node.actionContext,
      node.effectPreview,
    )
    clone.resolvedReplacement = node.resolvedReplacement
    clone.actionSpaceUse = node.actionSpaceUse
    clone.expandFlow = node.expandFlow
    clone.expandFlowIdStyle = node.expandFlowIdStyle
    clone.beforePhaseResolved = node.beforePhaseResolved
    clone.bodyStarted = node.bodyStarted
    clone.farmTargetSelection = node.farmTargetSelection
    clone.ownActionEvents = node.ownActionEvents ? structuredClone(node.ownActionEvents) : undefined
    clone.selectedBranchChoice = node.selectedBranchChoice
    clone.continuationParentHostNodeId = node.continuationParentHostNodeId
    return copySharedNodeMetadata(node, clone)
  }
  if (node instanceof SequenceNode) {
    const clone = new SequenceNode(
      `${node.id}-clone-${int.counterRef.value++}`,
      node.children.map((child) => cloneNode(int, child)),
    )
    clone.anytimeActionId = node.anytimeActionId
    clone.anytimeActivation = node.anytimeActivation
    if (node.completionPhase) clone.completionPhase = { ...node.completionPhase }
    if (node.completion) {
      const clonedIds = new Map(node.children.map((child, index) => [child.id, clone.children[index]!.id]))
      const clonedId = (id: string): string => {
        const mapped = clonedIds.get(id)
        if (!mapped) throw new Error(`missing cloned completion scope child: ${id}`)
        return mapped
      }
      clone.completion = { ...structuredClone(node.completion),
        bodyId: clonedId(node.completion.bodyId), immediateId: clonedId(node.completion.immediateId), afterId: clonedId(node.completion.afterId),
      }
      const remapScope = (child: EngineNode): void => {
        if (child.primaryBodyId === node.id) child.primaryBodyId = clone.id
        if (child instanceof SequenceNode && child.completionPhase?.scopeId === node.id) child.completionPhase.scopeId = clone.id
        for (const descendant of getNodeChildren(child)) remapScope(descendant)
      }
      clone.children.forEach(remapScope)
    }
    return copySharedNodeMetadata(node, clone)
  }
  if (node instanceof ParallelNode) {
    const clone = new ParallelNode(
      `${node.id}-clone-${int.counterRef.value++}`,
      node.children.map((child) => cloneNode(int, child)),
    )
    clone.mode = node.mode
    clone.selectedChildId = node.selectedChildId
    clone.resolveAfterSelection = node.resolveAfterSelection
    clone.autoSelectSoleInitialTrigger = node.autoSelectSoleInitialTrigger
    clone.autoResolveIndependent = node.autoResolveIndependent
    clone.triggerOwnerPlayerId = node.triggerOwnerPlayerId
    clone.triggerChildren = node.triggerChildren.map((entry) => ({ ...entry }))
    clone.emittedChoices = [...node.emittedChoices]
    clone.emittedPromptKey = node.emittedPromptKey
    clone.emittedPromptParams = node.emittedPromptParams
    clone.emittedRequest = node.emittedRequest
    return copySharedNodeMetadata(node, clone)
  }
  if (node instanceof OrNode || node instanceof XorNode) {
    const children = node.children.map((child) => cloneNode(int, child))
    const clone = node instanceof OrNode
      ? new OrNode(`${node.id}-clone-${int.counterRef.value++}`, children, node.promptKey)
      : new XorNode(`${node.id}-clone-${int.counterRef.value++}`, children, node.promptKey)
    if (node.selectedChildId) {
      const selectedIndex = node.children.findIndex((child) => child.id === node.selectedChildId)
      clone.selectedChildId = selectedIndex >= 0 ? children[selectedIndex]?.id ?? null : null
    }
    if (node instanceof XorNode && clone instanceof XorNode && node.replacementOriginalNodeId) {
      const originalIndex = node.children.findIndex((child) => child.id === node.replacementOriginalNodeId)
      clone.replacementOriginalNodeId = children[originalIndex]?.id
      clone.replacementSourceCards = Object.fromEntries(children.map((child, index) => [
        child.id, node.replacementSourceCards?.[node.children[index]!.id],
      ]))
    }
    clone.emittedChoices = [...node.emittedChoices]
    clone.emittedPromptKey = node.emittedPromptKey
    clone.emittedPromptParams = node.emittedPromptParams
    clone.emittedRequest = node.emittedRequest
    clone.pendingActionId = node.pendingActionId
    clone.pendingContextSnapshot = node.pendingContextSnapshot
    return copySharedNodeMetadata(node, clone)
  }
  return node
}

export function resolveSubtree(node: EngineNode): void {
  if (
    node instanceof SequenceNode ||
    node instanceof ParallelNode ||
    node instanceof OrNode ||
    node instanceof XorNode
  ) {
    node.children.forEach((child) => resolveSubtree(child))
    node.resolve()
    return
  }
  if (node instanceof ActionNode) {
    node.setState('resolved')
    return
  }
  node.resolve()
}

export function sanitizePreviewResources(
  resources?: Partial<Resource>,
): Partial<Resource> | undefined {
  if (!resources) return undefined
  const sanitized: Partial<Resource> = {}
  Object.entries(resources).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    sanitized[key as keyof Resource] = value
  })
  return Object.keys(sanitized).length > 0 ? sanitized : undefined
}

export function mergePreviewResources(
  base: Partial<Resource>,
  delta?: Partial<Resource>,
): Partial<Resource> {
  const merged: Partial<Resource> = { ...base }
  Object.entries(delta ?? {}).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    const resourceKey = key as keyof Resource
    merged[resourceKey] = (merged[resourceKey] ?? 0) + value
  })
  return merged
}

const getActionFarmTarget = (node: ActionNode, context: ActionExecutionContext): ChoiceFarmTarget | undefined => {
  if (typeof node.params?.fieldId !== 'string') return undefined
  const player = (node.ownerPlayerId ? findPlayerById(context.state, node.ownerPlayerId) : undefined) ?? context.player
  const field = getLogicalFields(player).find((candidate) => candidate.id === node.params?.fieldId)
  if (!field) return undefined
  const resources: Partial<Resource> = {}
  for (const stack of field.stacks) resources[stack.kind] = (resources[stack.kind] ?? 0) + stack.remaining
  const positions = [...new Map(field.slots.filter((slot) => slot.layers.length > 0).map((slot) => [
    `${slot.tile.row}:${slot.tile.col}`,
    { ...slot.tile, ...(field.sourceCard ? { sourceCard: field.sourceCard, cardFieldSlot: slot.index } : {}) },
  ])).values()]
  return { kind: 'logical-field', fieldId: field.id, playerId: player.id, positions, resources }
}

export function getNodeFarmTarget(node: EngineNode, context: ActionExecutionContext): ChoiceFarmTarget | undefined {
  const actions = collectOrderedActionNodes(node)
  if (!actions) return undefined
  const targets = actions.map((action) => getActionFarmTarget(action, context)).filter((target) => target !== undefined)
  const unique = new Map(targets.map((target) => [`${target.playerId}:${target.kind === 'logical-field' ? target.fieldId : ''}`, target]))
  return unique.size === 1 ? [...unique.values()][0] : undefined
}

type ActionDescriptionContext = ActionExecutionContext & { showActors?: boolean }

export function getActionEffectPreview(node: ActionNode, registry?: ActionRegistry, context?: ActionDescriptionContext, descriptionPath: readonly string[] = []): ChoiceEffectPreview | undefined {
  if (context) {
    const definition = registry?.get(node.actionId)
    const previewContext = {
      ...context,
      player: (node.ownerPlayerId ? findPlayerById(context.state, node.ownerPlayerId) : undefined) ?? context.player,
      params: node.params,
      sourceCard: node.sourceCard,
      actionContext: { ...context.actionContext, ...node.actionContext },
    }
    if (definition?.costPreview && context.previewMode !== 'base') applyComputeCostResults(previewContext,
      new HookDispatcher(requireActionHookRegistry(context.actionHooks)).computeCosts({ ...previewContext, actionId: node.actionId }))
    if (context.previewMode === 'base' && definition?.costPreview?.dependsOnHouseType) {
      const price = definition.costPreview
      const parts: ChoiceDescriptionPreview[] = (['wood', 'clay', 'stone'] as const).flatMap(houseType => {
        const variant = { ...previewContext, player: { ...previewContext.player, houseType } }
        if (price.isStructurallyPossible?.(variant) === false) return []
        const effectPreview = definition.previewEffect?.(variant) ?? { kind: 'unitCost' as const, unit: price.unitCost, resourcesPaid: price.getBaseCost(variant), actionNameKey: definition.nameKey }
        return [{ kind: 'conditional', condition: { kind: 'house-type', houseType }, body: { kind: 'action', labelKey: definition.nameKey, showLabel: false, effectPreview } }]
      })
      return { kind: 'rule', description: { kind: 'group', operator: 'xor', separator: ' / ', parts } }
    }
    // A stage activation reads as the plan its card returns for this hook, on a detached preview.
    const activationFlow = node.actionId === 'activate-card-effect' && registry && !descriptionPath.includes(node.actionId)
      ? previewActivateCardEffectChild(node, previewContext).result?.flow
      : undefined
    if (activationFlow && registry) {
      const planned = buildFlowNode({ registry, counterRef: { value: 0 } }, applyDefaultSourceCardToFlow(activationFlow, node.sourceCard), previewContext.player.id)
      const description = getNodeDescriptionPreview(planned, registry, previewContext, [...descriptionPath, node.actionId])
      // An optional activation already says so; its plan does not repeat it.
      if (description) return { kind: 'rule', description: node.optional && description.optional ? { ...description, optional: undefined } : description }
    }
    if (definition?.flowFactory && registry && !descriptionPath.includes(node.actionId)) {
      const flow = definition.flowFactory(previewContext)
      if (flow) {
        const planned = buildFlowNode({ registry, counterRef: { value: 0 } }, applyDefaultSourceCardToFlow(flow, node.sourceCard), previewContext.player.id)
        const hasExplicitActor = (entry: ActionFlow): boolean => Boolean(entry.targetPlayerId) || entry.type !== 'leaf' && entry.children.some(hasExplicitActor)
        const description = getNodeDescriptionPreview(planned, registry, { ...previewContext, showActors: context.previewMode === 'base' && hasExplicitActor(flow) }, [...descriptionPath, node.actionId])
        if (description) return { kind: 'rule', description }
      }
    }
    const preview = definition?.previewEffect?.(previewContext)
    if (preview?.kind === 'actionSpace' && registry && !descriptionPath.includes(preview.spaceId)) {
      const target = context.state.actionSpaces.find(space => space.id === preview.spaceId)
      if (target) {
        const flow: ActionFlow = target.flow ?? { type: 'leaf', actionId: target.id }
        const targetNode = buildFlowNode({ registry, counterRef: { value: 0 } }, flow, previewContext.player.id)
        return { ...preview, description: getNodeDescriptionPreview(targetNode, registry, { ...previewContext, space: target, params: undefined }, [...descriptionPath, target.id]) }
      }
    }
    if (preview) return preview
    if (context.previewMode === 'base' && definition?.costPreview) return {
      kind: 'unitCost', unit: definition.costPreview.unitCost,
      resourcesPaid: definition.costPreview.getBaseCost(previewContext), actionNameKey: definition.nameKey,
    }

  }
  if (node.effectPreview) return node.effectPreview
  const params = sanitizePreviewResources(node.params)
  if (node.actionId === 'pay') {
    if (context && registry?.get('pay')?.previewEffect) return undefined
    const cost = node.params?.cost
    if (cost && typeof cost === 'object' && ('fees' in cost || 'fee' in cost || 'unitFee' in cost)) return undefined
    return { kind: 'payment', resourcesPaid: cost ? sanitizePreviewResources(cost) : params }
  }
  if (node.actionId === 'gain') {
    return { kind: 'resourceExchange', resourcesGained: params }
  }
  if (node.actionId === 'bonus-vp') {
    const bonusVp = bonusVpAmount(node.params)
    return bonusVp === undefined ? undefined : { kind: 'resourceExchange', bonusVp }
  }
  const target = context ? getActionFarmTarget(node, context) : undefined
  if (target?.kind === 'logical-field') return {
    kind: 'fieldContents', resources: target.resources,
    ...(target.positions[0]?.sourceCard ? { sourceCard: target.positions[0].sourceCard } : {}),
  }
  return undefined
}

export function collectOrderedActionNodes(node: EngineNode): ActionNode[] | null {
  if (node instanceof ActionNode) return [node]
  if (node instanceof SequenceNode) {
    const flattened: ActionNode[] = []
    for (const child of node.children) {
      const childActions = collectOrderedActionNodes(child)
      if (!childActions) return null
      flattened.push(...childActions)
    }
    return flattened
  }
  return null
}

/** Prune optional descendants and unresolved alternatives during storage projection. */
const collectMandatoryActionNodes = (node: EngineNode): ActionNode[] => {
  if (node.optional) return []
  if (node instanceof ActionNode) return [node]
  return node instanceof SequenceNode ? node.children.flatMap(collectMandatoryActionNodes) : []
}

const isBookkeepingAction = (node: ActionNode): boolean =>
  node.actionId === 'push-to-card-stack' ||
  (node.actionId === 'special-effect' && ['set-infobox', 'increment-extra-data', 'set-extra-data', 'increment-counter', 'set-counter', 'set-flag'].includes(String(node.params?.kind)))

export function getSequenceEffectPreview(node: SequenceNode, registry?: ActionRegistry, context?: ActionExecutionContext): ChoiceEffectPreview | undefined {
  const actions = collectOrderedActionNodes(node)
  const hasOptionalDescendant = (entry: EngineNode): boolean => getNodeChildren(entry).some((child) => child.optional || hasOptionalDescendant(child))
  if (!actions || hasOptionalDescendant(node) || new Set(actions.map((action) => action.ownerPlayerId ?? context?.player.id)).size > 1) return undefined
  const visible = actions.filter((action) => {
    if (!isBookkeepingAction(action)) return true
    const operation = readCardStorageOperation(action.params)
    return Boolean(action.sourceCard && operation && cardStorageAffectsScore(action.sourceCard, operation))
  })
  const [payment, ...rewards] = visible
  if (payment?.actionId !== 'pay' || rewards.length === 0 || !rewards.every((action) => action.actionId === 'gain' || action.actionId === 'bonus-vp')) return undefined
  if (rewards.some(action => action.actionId === 'gain' && (action.params?.payerId || action.params?.recipientMode === 'others' || (action.params?.recipientPlayerId && action.params.recipientPlayerId !== context?.player.id)))) return undefined
  const paymentPreview = getActionEffectPreview(payment, registry, context)
  if (paymentPreview?.kind !== 'payment' || paymentPreview.cardUsed || paymentPreview.sourceCards?.length) return undefined
  let resourcesGained: Partial<Resource> = {}
  let bonusVp = 0
  for (const action of rewards) {
    if (action.actionId === 'gain') resourcesGained = mergePreviewResources(resourcesGained, action.params)
    else {
      const amount = bonusVpAmount(action.params)
      if (amount === undefined) return undefined
      bonusVp += amount
    }
  }
  return {
    kind: 'resourceExchange',
    resourcesPaid: paymentPreview.resourcesPaid,
    resourcesGained: sanitizePreviewResources(resourcesGained),
    ...(bonusVp > 0 ? { bonusVp } : {}),
  }
}

export function getNodeEffectPreview(node: EngineNode, registry?: ActionRegistry, context?: ActionExecutionContext): ChoiceEffectPreview | undefined {
  if (node instanceof ActionNode) {
    return getActionEffectPreview(node, registry, context)
  }
  if (node instanceof SequenceNode) {
    const aggregated = getSequenceEffectPreview(node, registry, context)
    if (aggregated) return aggregated
    for (const child of node.children) {
      const preview = getNodeEffectPreview(child, registry, context)
      if (preview) return preview
    }
    return undefined
  }
  if (
    node instanceof ParallelNode ||
    node instanceof OrNode ||
    node instanceof XorNode
  ) {
    for (const child of node.children) {
      const preview = getNodeEffectPreview(child, registry, context)
      if (preview) return preview
    }
  }
  return undefined
}

type SpecialEffectDescriptionParams = {
  kind?: unknown
  accepted?: unknown
}

const specialEffectDescriptionLabelKey = (node: ActionNode): string | null | undefined => {
  if (node.actionId !== 'special-effect') return undefined
  const params = node.params as SpecialEffectDescriptionParams | undefined
  if (!params || typeof params.kind !== 'string') return 'actions.special-effect.apply.name'
  if (params.kind === 'emit-card-triggered' && params.accepted === false) {
    return 'actions.special-effect.emit-card-triggered.declined.name'
  }
  switch (params.kind) {
    case 'set-infobox':
      return null
    case 'increment-extra-data':
    case 'set-extra-data':
    case 'increment-counter':
    case 'set-counter':
    case 'set-flag':
      return `actions.special-effect.${params.kind}.name`
    case 'pop-card-stack-top':
    case 'swap-improvement-with-board':
    case 'return-card-to-board':
    case 'pledge-improvement':
    case 'consume-pending-extra-turns':
    case 'remove-future-meeples':
    case 'promote-first-newborn':
    case 'remove-field-crop':
    case 'remove-field-crops':
    case 'consume-fence':
    case 'add-resource-to-space':
    case 'build-stable-on-first-empty-tile':
    case 'move-resource-between-spaces':
    case 'plant-additional-good':
    case 'emit-card-triggered':
      return `actions.special-effect.${params.kind}.name`
    default:
      return 'actions.special-effect.apply.name'
  }
}

const descriptionSeparatorForNode = (node: EngineNode): string => {
  if (node instanceof SequenceNode) return ', '
  if (node instanceof XorNode) return ' / '
  if (node instanceof OrNode) return ' + '
  if (node instanceof ParallelNode) return ' | '
  return ''
}

const cardChoiceLabelKeyPattern = /^cards\.[^.]+\.choice$/

export function getNodeDescriptionPreview(
  node: EngineNode,
  registry: ActionRegistry,
  context?: ActionDescriptionContext,
  descriptionPath: readonly string[] = [],
): ChoiceDescriptionPreview | undefined {
  const actor = context && node.ownerPlayerId && (context.showActors ? node instanceof ActionNode : node.ownerPlayerId !== context.player.id)
    ? findPlayerById(context.state, node.ownerPlayerId) : undefined
  const metadata = {
    ...(node.optional ? { optional: true } : {}),
    ...(actor && context ? { actor: { playerId: actor.id, name: actor.name,
      nameIsDefault: actor.nameIsDefault === true, index: context.state.players.indexOf(actor) } } : {}),
  }
  if (node instanceof ActionNode) {
    const action = registry.get(node.actionId)
    if (!action) return undefined
    if (node.expandFlow && action.flow && !descriptionPath.includes(node.actionId)) {
      const flow = mergeContextIntoFlow(action.flow, node.actionContext, node.sourceCard)
      const expanded = buildFlowNode({ registry, counterRef: { value: 0 } }, flow,
        node.ownerPlayerId, undefined, node.expandFlowIdStyle)
      expanded.optional ||= node.optional
      return getNodeDescriptionPreview(expanded, registry, context, [...descriptionPath, node.actionId])
    }
    const specialEffectLabelKey = specialEffectDescriptionLabelKey(node)
    const isCardChoiceLabel =
      !!node.choiceLabelKey && cardChoiceLabelKeyPattern.test(node.choiceLabelKey)
    const useChoiceLabelAsDescription =
      !!node.choiceLabelKey && !isCardChoiceLabel
    const effectPreview = getActionEffectPreview(node, registry, context, descriptionPath)
    if ((specialEffectLabelKey === null || isBookkeepingAction(node)) && !effectPreview && !useChoiceLabelAsDescription) return undefined
    const redundantScheduleLabel = (effectPreview?.kind === 'rule' || effectPreview?.kind === 'ruleOperation' || effectPreview?.kind === 'formulaGain' || effectPreview?.kind === 'futureSchedule' || effectPreview?.kind === 'futureOffers' || effectPreview?.kind === 'actionSpace' || effectPreview?.kind === 'cardScore' || effectPreview?.kind === 'fieldContents') &&
      (!useChoiceLabelAsDescription || node.choiceLabelKey === `cards.${node.sourceCard}.name`)
    return {
      kind: 'action',
      ...metadata,
      ...(redundantScheduleLabel ? { showLabel: false } : {}),
      // A stage activation is named by the card it activates, not by the internal action.
      labelKey: useChoiceLabelAsDescription
        ? node.choiceLabelKey!
        : specialEffectLabelKey
          ?? (node.actionId === 'activate-card-effect' && node.sourceCard ? `cards.${node.sourceCard}.name` : undefined)
          ?? (isCardChoiceLabel ? action.descriptionKey : action.nameKey),
      labelParams: useChoiceLabelAsDescription ? node.choiceLabelParams : undefined,
      effectPreview,
    }
  }
  if (node instanceof SequenceNode) {
    const effectPreview = getSequenceEffectPreview(node, registry, context)
    if (effectPreview) return {
      kind: 'action',
      ...metadata,
      labelKey: node.choiceLabelKey ?? 'ui.interactionResourceExchange',
      ...(node.choiceLabelKey ? { labelParams: node.choiceLabelParams } : { showLabel: false }),
      effectPreview,
    }
  }
  if (
    node instanceof SequenceNode ||
    node instanceof XorNode ||
    node instanceof OrNode ||
    node instanceof ParallelNode
  ) {
    // Only deterministic storage writes are projected in order. Resource/farm actions
    // and unresolved alternatives are never executed to predict a branch's score.
    const projection = context && node instanceof SequenceNode ? {
      ...context,
      state: { ...context.state, players: context.state.players.map((player) => ({ ...player, cardStates: structuredClone(player.cardStates ?? {}), resources: { ...player.resources } })) },
    } : context
    if (projection && node instanceof SequenceNode) projection.player = findPlayerById(projection.state, projection.player.id) ?? projection.player
    const parts = node.children
      .map((child) => {
        const description = getNodeDescriptionPreview(child, registry, projection, descriptionPath)
        if (projection && node instanceof SequenceNode && !child.optional) {
          for (const action of collectMandatoryActionNodes(child)) {
            if (action.optional || !action.sourceCard) continue
            const operation = action.actionId === 'pop-card-stack' ? readCardStorageOperation({ kind: 'pop-card-stack' })
              : action.actionId === 'push-to-card-stack' ? readCardStorageOperation({ kind: 'push-card-stack', item: action.params?.item })
              : action.actionId === 'special-effect' ? readCardStorageOperation(action.params) : undefined
            const actor = findPlayerById(projection.state, action.ownerPlayerId ?? context!.player.id)
            const target = actor ? resolveActionTargetPlayer(projection.state, actor, { ...projection.actionContext, ...action.actionContext }) : undefined
            if (operation && target) applyCardStorageOperation(target, action.sourceCard, operation)
          }
        }
        return description
      })
      .filter((part): part is ChoiceDescriptionPreview => part !== undefined)
    if (parts.length === 0) return undefined
    // A one-part group reads as that part; an optional group keeps its optionality on it.
    if (parts.length === 1 && !actor && !node.choiceLabelKey) return node.optional ? { ...parts[0]!, optional: true } : parts[0]
    return {
      kind: 'group',
      ...metadata,
      ...(node.choiceLabelKey ? { labelKey: node.choiceLabelKey, labelParams: node.choiceLabelParams } : {}),
      operator: node instanceof SequenceNode ? 'sequence' : node instanceof XorNode ? 'xor' : node instanceof OrNode ? 'or' : 'parallel',
      separator: descriptionSeparatorForNode(node),
      parts,
    }
  }
  return undefined
}

export function buildFlowNode(
  int: Pick<EngineInternals, 'registry' | 'counterRef'>,
  flow: ActionFlow,
  ownerPlayerId?: string,
  inheritedOptionId?: string,
  idStyle: 'flow' | 'session' = 'flow',
): EngineNode {
  const node = buildFlowNodeContent(int, flow, ownerPlayerId, inheritedOptionId, idStyle)
  node.anytimeWindow = flow.anytimeWindow
  if (flow.type !== 'leaf') node.requiresExplicitChoice = flow.requiresExplicitChoice
  return node
}

function buildFlowNodeContent(
  int: Pick<EngineInternals, 'registry' | 'counterRef'>,
  flow: ActionFlow,
  ownerPlayerId: string | undefined,
  inheritedOptionId: string | undefined,
  idStyle: 'flow' | 'session',
): EngineNode {
  const optionId = flow.optionId ?? inheritedOptionId
  const nextId = () => `flow-${int.counterRef.value++}`
  const nextActionId = (actionId: string) =>
    idStyle === 'session'
      ? `action-${actionId}-${int.counterRef.value++}`
      : nextId()
  const nextSequenceId = (actionId?: string) =>
    idStyle === 'session'
      ? actionId
        ? `seq-${actionId}-${int.counterRef.value++}`
        : `seq-${int.counterRef.value++}`
      : nextId()
  const nextCompositeId = (prefix: 'par' | 'or' | 'xor') =>
    idStyle === 'session'
      ? `${prefix}-${int.counterRef.value++}`
      : nextId()
  const attachCompositeChoiceLabel = (node: EngineNode, source: ActionFlow): EngineNode =>
    idStyle === 'session' && !source.optionId
      ? node
      : attachChoiceLabel(node, source.choiceLabelKey, source.choiceLabelParams)
  if (flow.targetPlayerId) {
    const { targetPlayerId, ...innerFlow } = flow
    const scopedNode = buildFlowNode(int, innerFlow, targetPlayerId, optionId, idStyle)
    return stampOwner(scopedNode, targetPlayerId)
  }
  if (flow.type === 'leaf') {
    const actionNode = new ActionNode(
      nextActionId(flow.actionId),
      flow.actionId,
      flow.sourceCard,
      flow.params,
      flow.choiceLabelKey,
      flow.choiceLabelParams,
      optionId ? { ...(flow.actionContext ?? {}), optionId } : flow.actionContext,
      flow.effectPreview,
    )
    actionNode.expandFlow = flow.expandFlow
    actionNode.completionBarrier = flow.completionBarrier
    actionNode.expandFlowIdStyle = flow.expandFlow ? idStyle : undefined
    if (flow.spaceUse) {
      const scope = wrapSpaceUse(nextSequenceId('space-use'), actionNode, flow.actionId, flow.spaceUse, ownerPlayerId, actionNode.actionContext, flow.spaceUse.completePlacement === true)
      return attachChoiceLabel(flow.optional ? markOptional(scope, flow.promptKey) : scope, flow.choiceLabelKey, flow.choiceLabelParams)
    }
    // A nonoptional leaf owns its initial request. Optional metadata belongs
    // to the optional prompt, not the action's later selection or continuation.
    if (flow.optional !== true) actionNode.anytimeWindow = flow.anytimeWindow
    const definition = int.registry.get(flow.actionId)
    if (definition?.resolveChoice && !definition.skipChoiceWrap) {
      const sequence = new SequenceNode(nextSequenceId(flow.actionId), [actionNode])
      const node = flow.optional ? markOptional(sequence, flow.promptKey) : sequence
      return attachChoiceLabel(node, flow.choiceLabelKey, flow.choiceLabelParams)
    }
    const node = flow.optional ? markOptional(actionNode, flow.promptKey) : actionNode
    return attachChoiceLabel(node, flow.choiceLabelKey, flow.choiceLabelParams)
  }
  const children = flow.children.map((child) => buildFlowNode(int, child, ownerPlayerId, optionId, idStyle))
  if (flow.type === 'seq') {
    const sequence = new SequenceNode(nextSequenceId(), children)
    sequence.anytimeActionId = flow.anytimeActionId
    sequence.anytimeActivation = flow.anytimeActivation
    const scope = flow.moorCompletion
      ? wrapPrimaryBody(nextSequenceId('moor-completion'), sequence, { kind: 'moor', frame: flow.moorCompletion }, flow.moorCompletion.playerId)
      : sequence
    const node = flow.optional ? markOptional(scope, flow.promptKey) : scope
    return attachCompositeChoiceLabel(node, flow)
  }
  if (flow.type === 'parallel') {
    const parallel = new ParallelNode(nextCompositeId('par'), children)
    if (flow.mode === 'trigger-select') {
      parallel.mode = 'trigger-select'
      parallel.resolveAfterSelection = flow.triggerSelectOnce === true
      parallel.autoSelectSoleInitialTrigger = children.every(child => isActivateCardActionNode(child) && child.params.phase === 'before')
      parallel.triggerOwnerPlayerId = ownerPlayerId
      parallel.triggerChildren = children.map((child, index) => ({
        nodeId: child.id,
        cardId: isActivateCardActionNode(child) ? child.params.cardId : flow.children[index]?.sourceCard ?? `child-${index}`,
        listenerId: isActivateCardActionNode(child) ? child.params.listenerId : '',
        mandatory: isActivateCardActionNode(child) ? child.params.mandatory === true : flow.children[index]?.optional !== true,
      }))
    }
    const node = flow.optional ? markOptional(parallel, flow.promptKey) : parallel
    return attachCompositeChoiceLabel(node, flow)
  }
  if (flow.type === 'xor') {
    const xor = new XorNode(nextCompositeId('xor'), children, flow.promptKey)
    const node = flow.optional ? markOptional(xor, flow.promptKey) : xor
    return attachCompositeChoiceLabel(node, flow)
  }
  const or = new OrNode(nextCompositeId('or'), children, flow.promptKey)
  const node = flow.optional ? markOptional(or, flow.promptKey) : or
  return attachCompositeChoiceLabel(node, flow)
}

export function buildOwnedFlowNode(
  int: EngineInternals,
  flow: ActionFlow,
  ownerPlayerId: string,
  actionContext?: Record<string, unknown>,
): EngineNode {
  if (isInjectedAnytimeActionContext(actionContext)) flow = tagInjectedAnytimeFlow(flow)
  return stampOwner(buildFlowNode(int, flow, ownerPlayerId), ownerPlayerId)
}

export function buildReplacementChoiceNode(
  int: EngineInternals,
  context: FlowDoableContext,
  actionNode: ActionNode,
  replacement: ComputeReplaceResult,
  optionalHost?: EngineNode,
): XorNode | undefined {
  if (replacement.alternatives.length === 0) return undefined
  const flow = buildReplaceChoiceFlow(
    { ...actionNode, optional: optionalHost?.optional, optionalPromptKey: optionalHost?.optionalPromptKey },
    replacement.alternatives.map((alternative) => ({
      ...alternative,
      flow: applyDefaultSourceCardToFlow(alternative.flow, alternative.sourceCard),
    })),
    replacement.actionId,
  )
  const node = buildOwnedFlowNode(int, flow, context.player.id, context.actionContext) as XorNode
  node.replacementSourceCards = Object.fromEntries(node.children.slice(0, -1).map((child, index) => [
    child.id, replacement.alternatives[index]!.sourceCard,
  ]))
  const original = node.children.at(-1)!
  const originalAction = findActionNode(original)
  if (originalAction && replacement.actionId === actionNode.actionId) originalAction.actionSpaceUse = actionNode.actionSpaceUse
  if (originalAction?.expandFlow) originalAction.expandFlowIdStyle = actionNode.expandFlowIdStyle
  const alternatives = node.children.slice(0, -1).filter((child) => canStartNode(int, context, child))
  if (alternatives.length === 0) return undefined
  node.children = [...alternatives, original]
  node.replacementOriginalNodeId = original.id
  node.promptKey = 'ui.interactionSelectReplacement'
  enforceCompositeContinuationMandatory(node)
  return node
}

/**
 * Walk a flow subtree and stamp outer `actionContext` / `sourceCard` onto
 * every leaf — used by the leaf `expandFlow` path so the inner flow's
 * leaves carry jump metadata (viaCardJump / jumpChain / sourceCard) into
 * downstream listeners. Outer context fields are merged with **inner
 * priority**: any field already set on the inner leaf wins. Always returns
 * a deep copy — never mutates the input flow (action.flow is a
 * module-level constant).
 */
export function mergeContextIntoFlow(
  flow: ActionFlow,
  outerContext: Record<string, unknown> | undefined,
  outerSourceCard: string | undefined,
): ActionFlow {
  if (flow.type === 'leaf') {
    const merged = outerContext
      ? { ...outerContext, ...(flow.actionContext ?? {}) }
      : flow.actionContext
        ? { ...flow.actionContext }
        : undefined
    return {
      ...flow,
      sourceCard: flow.sourceCard ?? outerSourceCard,
      actionContext: merged,
    }
  }
  return {
    ...flow,
    children: flow.children.map((c) =>
      mergeContextIntoFlow(c, outerContext, outerSourceCard),
    ),
  }
}

export function resolveTrueAction(actionContext?: Record<string, unknown>) {
  return actionContext?.trueAction !== false
}

export function buildListenerEvent(
  executionContext: Pick<ActionExecutionContext, 'sourceCard' | 'actionContext' | 'params'>,
  extraEvent: Record<string, unknown> = {},
) {
  const actionContext = executionContext.actionContext
    ? { ...executionContext.actionContext }
    : undefined
  return {
    ...extraEvent,
    sourceCard: executionContext.sourceCard,
    ...(executionContext.actionContext ?? {}),
    ...(actionContext ? { actionContext } : {}),
    ...(executionContext.params ? { params: { ...executionContext.params } } : {}),
    trueAction: resolveTrueAction(executionContext.actionContext),
  }
}

/** Append computeArgs options only to choices that allow additions after execution. */
export function appendComputeArgsOptions(
  action: ActionDefinition,
  request: InteractionRequest,
  computeArgs: () => ActionHookResult[],
): InteractionRequest {
  if (request.kind !== 'choice' || action.authoritativeChoiceOptions || action.getBaseChoiceOptions) return request
  const additions = computeArgs().flatMap(result => result.extraOptions ?? [])
  if (!additions.length) return request
  const seen = new Set(request.options.map(option => option.value))
  const extraOptions: ActionChoiceOption[] = []
  for (const option of additions) {
    if (!option || seen.has(option.value)) continue
    seen.add(option.value)
    extraOptions.push(option)
  }
  return extraOptions.length ? { ...request, options: [...request.options, ...extraOptions] } : request
}

/**
 * Opt-in choice flow for actions that declare `getBaseChoiceOptions`.
 * Returns:
 *   - `null` when the action does not opt in (caller should run `execute()`).
 *   - a `fail` result when no candidate option is affordable.
 *   - the result of `action.resolveChoice` when exactly one option is affordable
 *     (auto short-circuit, no UI choice presented).
 *   - a `choice` result with the merged & affordability-filtered options when
 *     two or more options remain (caller hands it to the regular choice flow).
 * Mutates `executionContext.params.selectedOption` for the auto-resolve case so
 * downstream `immediatelyAfter/after` hooks can read which option was picked.
 */
export function maybeBuildChoiceCandidates(
  int: EngineInternals,
  executionContext: ActionExecutionContext,
  action: ActionDefinition,
  actionId: string,
  eventSink: EventSink,
): ActionExecutionResult | null {
  if (!action.getBaseChoiceOptions) return null
  const baseOpts = action.getBaseChoiceOptions(executionContext) ?? []
  const candidateResults = int.hooks.computeChoiceCandidates({
    ...executionContext,
    actionId,
  })
  const extraOpts = candidateResults
    .flatMap((entry) => entry.extraOptions ?? [])
    .filter((opt): opt is ActionChoiceOption => Boolean(opt))
  const seen = new Set<string>()
  const merged: ActionChoiceOption[] = []
  for (const opt of [...baseOpts, ...extraOpts]) {
    if (seen.has(opt.value)) continue
    seen.add(opt.value)
    merged.push(opt)
  }
  const affordable = merged.filter((opt) => {
    const probeCtx = {
      ...executionContext,
      params: { ...(executionContext.params ?? {}), selectedOption: opt.value },
      actionId,
    }
    return int.hooks.isOptionAffordable(probeCtx, action)
  })
  if (affordable.length === 0) {
    return { type: 'fail', errorKey: action.noChoiceLogKey ?? 'log.action' }
  }
  if (affordable.length === 1 && action.resolveChoice) {
    const value = affordable[0]!.value
    executionContext.params = {
      ...(executionContext.params ?? {}),
      selectedOption: value,
    }
    const selectedCostResults = int.hooks.computeCosts({
      ...executionContext,
      actionId,
    })
    applyComputeCostResults(executionContext, selectedCostResults)
    return action.resolveChoice({ ...executionContext, completedTransactionEvents: int.events.currentTransactionEvents(), eventSink }, value, undefined)
  }
  return {
    type: 'request',
    request: { kind: 'choice', options: affordable },
    promptKey: action.choicePromptKey,
  }
}

export function buildChoiceExecutionContext(
  context: Pick<ActionExecutionContext, 'actionHooks' | 'state' | 'player' | 'space' | 'emitPrivateEvent' | 'reportProtectedObservation'>,
  base?: Pick<ActionExecutionContext, 'params' | 'costs' | 'costTrades' | 'costBonuses' | 'paymentResourceProviders' | 'costAttribution' | 'sourceCard' | 'actionContext'> | null,
): ActionExecutionContext {
  return {
    actionHooks: context.actionHooks,
    state: context.state,
    player: context.player,
    space: context.space,
    params: base?.params,
    costs: base?.costs,
    costTrades: base?.costTrades,
    costBonuses: base?.costBonuses,
    paymentResourceProviders: base?.paymentResourceProviders,
    costAttribution: base?.costAttribution,
    sourceCard: base?.sourceCard,
    actionContext: base?.actionContext,
    emitPrivateEvent: context.emitPrivateEvent,
    reportProtectedObservation: context.reportProtectedObservation,
  }
}

const withResourcePreviewForContinuation = (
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

export function getBeforeContinuationContext(
  int: EngineInternals,
  context: ActionExecutionContext,
  node: ParallelNode,
  actionId: string,
): ActionExecutionContext & { actionId: string } {
  const activation = node.children.find((child) =>
    isActivateCardActionNode(child) && child.params.phase === 'before' && child.params.actionId === actionId)
  const hostId = activation && isActivateCardActionNode(activation) ? activation.params.beforeHostNodeId : undefined
  const host = hostId ? int.tree.findNodeById(hostId) : undefined
  if (activation && isActivateCardActionNode(activation) && activation.params.beforeSpaceId) {
    const space = context.state.actionSpaces.find(space => space.id === activation.params.beforeSpaceId)
    const player = context.state.players.find(player => player.id === activation.params.triggerPlayerId)
    const capturedContext = activation.params.event.actionContext
    if (space && player) return {
      ...context, actionId: space.id, space, player, sourceCard: undefined, params: undefined,
      actionContext: { ...(capturedContext && typeof capturedContext === 'object' ? capturedContext : {}), targetSpaceId: space.id },
    }
  }
  if (!(host instanceof ActionNode)) return { ...context, actionId }
  return {
    ...context,
    actionId: host.resolvedReplacement?.actionId ?? host.actionId,
    player: context.state.players.find((player) => player.id === host.ownerPlayerId) ?? context.player,
    space: context.state.actionSpaces.find((space) => space.id === host.actionContext?.targetSpaceId) ?? context.space,
    params: host.params,
    sourceCard: host.resolvedReplacement?.sourceCard ?? host.sourceCard,
    actionContext: { ...host.actionContext, ...(host.resolvedReplacement ? { checkedReplaceAction: true } : {}) },
  }
}

export const canActionContinueWithoutBeforeTriggers = (
  int: EngineInternals,
  context: ActionExecutionContext,
  actionId: string,
  resources?: Resource,
): boolean => {
  const scopedContext = withResourcePreviewForContinuation(context, resources)
  return isActionStrictlyDoableWithoutBeforeTriggers(int, scopedContext, actionId)
}

export const isActionStrictlyDoableWithoutBeforeTriggers = (
  int: EngineInternals,
  context: ActionExecutionContext & Partial<Pick<ActionHookContext, 'transactionEvents' | 'eventQuery'>>,
  actionId: string,
): boolean => {
  const action = int.registry.get(actionId)
  if (!action) return false
  return isActionDoableInFlowContext({
    ...context, actionHooks: int.hooks.actionHooks, actionId, action,
    actionContext: { ...context.actionContext, skipBeforeTriggers: true },
    resolveAction: actionId => int.registry.get(actionId),
  })
}

/**
 * Apply an InteractionRequest emitted by action execution to the node that
 * now owns the waiting state. The host remains unresolved; `pending` is the
 * marker that makes subsequent `proceed()` calls re-emit the prompt instead
 * of executing the action again.
 */
export function applyInteractionRequest(
  int: EngineInternals,
  args: {
    targetNode: EngineNode | null
    hostNodeId: string | null
    request: InteractionRequest
    promptKey?: PromptKey
    promptParams?: Record<string, unknown>
    choiceOptions: ActionChoiceOption[]
    actionId: string
    ownerNodeId: string | null
    params: ActionExecutionContext['params']
    costs: ActionExecutionContext['costs']
    costTrades?: ActionExecutionContext['costTrades']
    costBonuses?: ActionExecutionContext['costBonuses']
    paymentResourceProviders?: ActionExecutionContext['paymentResourceProviders']
    costAttribution?: ActionExecutionContext['costAttribution']
    sourceCard: string | undefined
    actionContext: Record<string, unknown> | undefined
    /** Optional ActionDef-declared actionContext patch (typically extracted
     *  from `result.extraData.actionContextWrite`). When provided the helper
     *  performs the shallow merge so all three call sites can stop repeating
     *  the same boilerplate inline. */
    contextWritePatch?: Record<string, unknown>
    /** When true, keep the existing envelope owner pointer during multi-step
     *  resolveChoice prompts. */
    preserveOwner?: boolean
  },
): void {
  const { targetNode, hostNodeId, request, promptKey, promptParams, choiceOptions, actionId, ownerNodeId } = args
  const host = targetNode ?? (hostNodeId ? int.tree.findNodeById(hostNodeId) : null)
  if (!host) {
    int.pendingNodeIdRef.value = hostNodeId
    return
  }
  const existingOwnerNodeId = host.getPending()?.ownerNodeId
  const mergedActionContext = args.contextWritePatch
    ? { ...(args.actionContext ?? {}), ...args.contextWritePatch }
    : args.actionContext
  host.setPending({
    hostNodeId: host.id,
    request,
    choices: choiceOptions,
    promptKey,
    promptParams,
    sourceCard: resolveChoiceSourceCard(args.sourceCard, choiceOptions),
    pendingActionId: actionId,
    ownerNodeId: args.preserveOwner ? (existingOwnerNodeId ?? ownerNodeId) : ownerNodeId,
    contextSnapshot: {
      params: args.params,
      costs: args.costs,
      costTrades: args.costTrades,
      costBonuses: args.costBonuses,
      paymentResourceProviders: args.paymentResourceProviders,
      costAttribution: args.costAttribution,
      sourceCard: resolveChoiceSourceCard(args.sourceCard, choiceOptions),
      actionContext: mergedActionContext,
    },
    effectiveOwnerPlayerId: ownerFromRequest(request) ?? host.ownerPlayerId,
    syntheticKind: requestSyntheticKind(request, actionId),
  })
  int.pendingNodeIdRef.value = host.id
}

export function snapshotCompositeEmit(int: EngineInternals): {
  nodeId: string
  promptKey?: PromptKey
  promptParams?: Record<string, unknown>
  options: ActionChoiceOption[]
  request?: InteractionRequest
} | null {
  if (int.pendingNodeIdRef.value === null) return null
  const node = int.tree.findNodeById(int.pendingNodeIdRef.value)
  if (!node) return null
  if (node instanceof OrNode || node instanceof XorNode) {
    if (node.emittedChoices.length === 0 && node.emittedRequest === undefined) return null
    return {
      nodeId: node.id,
      promptKey: node.emittedPromptKey,
      promptParams: node.emittedPromptParams,
      options: node.emittedChoices,
      request: node.emittedRequest,
    }
  }
  if (node instanceof ParallelNode && node.mode === 'trigger-select') {
    if (node.emittedChoices.length === 0 && node.emittedRequest === undefined) return null
    return {
      nodeId: node.id,
      promptKey: node.emittedPromptKey,
      promptParams: node.emittedPromptParams,
      options: node.emittedChoices,
      request: node.emittedRequest,
    }
  }
  return null
}

function requestSyntheticKind(
  request: InteractionRequest,
  pendingActionId?: string | null,
): PendingSyntheticKind | undefined {
  if (pendingActionId === '__interaction_only__') return 'interaction-only'
  if (request.kind === 'feed') return 'feed'
  if (request.kind === 'heating') return 'heating'
  if (request.kind === 'confirm-next-player') return 'confirm-next-player'
  if (request.kind === 'confirm-player-switch') return 'confirm-player-switch'
  if (request.kind === 'farm-select') return 'farm-select'
  return undefined
}

function sourceCardFromContextSnapshot(snapshot: unknown): string | undefined {
  if (!snapshot || typeof snapshot !== 'object') return undefined
  const sourceCard = (snapshot as { sourceCard?: unknown }).sourceCard
  return typeof sourceCard === 'string' ? sourceCard : undefined
}

function costOverrideFromContextSnapshot(
  snapshot: unknown,
): ActionExecutionContext['costs'] | undefined {
  if (!snapshot || typeof snapshot !== 'object') return undefined
  const costs = (snapshot as { costs?: unknown }).costs
  return costs && typeof costs === 'object'
    ? costs as ActionExecutionContext['costs']
    : undefined
}

export function pendingViewFromEnvelope(envelope: PendingEnvelope | null): PendingView | null {
  if (!envelope) return null
  const choices = pendingEnvelopeChoices(envelope)
  const sourceCard = resolveChoiceSourceCard(
    envelope.sourceCard ?? sourceCardFromContextSnapshot(envelope.contextSnapshot),
    choices,
  )
  const costOverride = costOverrideFromContextSnapshot(envelope.contextSnapshot)
  return {
    request: envelope.request,
    ...(choices.length > 0 ? { choices } : {}),
    ...(envelope.promptKey !== undefined ? { promptKey: envelope.promptKey } : {}),
    ...(envelope.promptParams !== undefined ? { promptParams: envelope.promptParams } : {}),
    ...(sourceCard !== undefined ? { sourceCard } : {}),
    ...(envelope.effectiveOwnerPlayerId !== undefined
      ? { effectiveOwnerPlayerId: envelope.effectiveOwnerPlayerId }
      : {}),
    ...(envelope.syntheticKind !== undefined ? { syntheticKind: envelope.syntheticKind } : {}),
    ...(costOverride !== undefined ? { costOverride } : {}),
  }
}

export function pendingCursorFromEnvelope(envelope: PendingEnvelope | null): PendingCursor | null {
  if (!envelope) return null
  return {
    hostNodeId: envelope.hostNodeId,
    pendingActionId: envelope.pendingActionId,
    ownerNodeId: envelope.ownerNodeId,
    contextSnapshot: envelope.contextSnapshot,
    internalHostNodeId: envelope.internalHostNodeId,
    internalResultKey: envelope.internalResultKey,
    internalPaymentInfoFrom: envelope.internalPaymentInfoFrom,
  }
}

function ownerFromRequest(request: InteractionRequest): string | undefined {
  return request.kind === 'select-trigger' ? request.ownerPlayerId : undefined
}

function choiceRequest(options: ActionChoiceOption[]): InteractionRequest {
  return { kind: 'choice', options }
}

export function pendingEnvelopeFromHostNode(node: EngineNode | null): PendingEnvelope | null {
  if (!node) return null
  const pending = node.getPending()
  if (pending) return pending

  if (node instanceof OrNode || node instanceof XorNode) {
    if (node.emittedChoices.length === 0 && !node.emittedRequest) return null
    const request = node.emittedRequest ?? choiceRequest(node.emittedChoices)
    const sourceCard = sourceCardFromContextSnapshot(node.pendingContextSnapshot)
    return {
      hostNodeId: node.id,
      request,
      choices: node.emittedChoices,
      promptKey: node.emittedPromptKey,
      promptParams: node.emittedPromptParams,
      sourceCard,
      pendingActionId: node.pendingActionId ?? undefined,
      ownerNodeId: null,
      contextSnapshot: node.pendingContextSnapshot,
      effectiveOwnerPlayerId: ownerFromRequest(request) ?? node.ownerPlayerId,
      syntheticKind: requestSyntheticKind(request, node.pendingActionId),
    }
  }

  if (node instanceof ParallelNode && node.mode === 'trigger-select') {
    if (node.emittedChoices.length === 0 && !node.emittedRequest) return null
    const request = node.emittedRequest ?? choiceRequest(node.emittedChoices)
    return {
      hostNodeId: node.id,
      request,
      choices: node.emittedChoices,
      promptKey: node.emittedPromptKey,
      promptParams: node.emittedPromptParams,
      ownerNodeId: null,
      effectiveOwnerPlayerId: ownerFromRequest(request) ?? node.ownerPlayerId,
      syntheticKind: requestSyntheticKind(request),
    }
  }

  if (node instanceof ActionNode && node.emittedRequest) {
    const request = node.emittedRequest
    return {
      hostNodeId: node.id,
      request,
      choices: request.kind === 'choice' ? request.options : undefined,
      sourceCard: node.sourceCard,
      pendingActionId: node.actionId,
      ownerNodeId: null,
      effectiveOwnerPlayerId: ownerFromRequest(request) ?? node.ownerPlayerId,
      syntheticKind: requestSyntheticKind(request, node.actionId),
    }
  }

  return null
}

/** Preserve the legacy first-effect view while deriving the complete description once. */
export const firstDescriptionEffect = (description?: ChoiceDescriptionPreview): ChoiceEffectPreview | undefined =>
  description?.kind === 'action' ? description.effectPreview : description?.kind === 'conditional' ? firstDescriptionEffect(description.body) : description?.parts.map(firstDescriptionEffect).find((effect) => effect !== undefined)
