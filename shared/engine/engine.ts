import { applyFixedPaymentToProbe } from '../actions/effects/pay'
import { continuationHostIdOf, continuationParentHostIdOf } from './continuation-host'
import { parseAnytimeActivation } from '../contract/anytime-activation'
import type {
  ActionExecutionResult,
  ProtectedObservation,
  ActionExecutionContext,
  ActionFlow,
  ActionSpace,
  PlayerState,
  GameState,
  ActionChoiceOption,
  InteractionRequest,
  ChoiceDescriptionPreview,
} from '../contract/types'
import type { PromptKey } from '../contract/prompt-keys'
import {
  ActionNode,
  OrNode,
  ParallelNode,
  SequenceNode,
  XorNode,
} from './nodes'
import type { EngineNode, EngineStepResult, NodeCursor, EngineChoiceResult } from './types'
import type { PendingEnvelope } from './types'
import { ActionRegistry } from './registry'
import { HookDispatcher } from './dispatcher'
import { EngineTree, hasStartedDescendant } from './tree'
import { LogStore } from './log-store'
import { INTERACTION_ONLY_ACTION_ID } from './engine-stack'
import { restoreCollectContexts } from './retained-collect'
import { EventStore } from '../events/store'
import { createEventQuery } from '../events/query'
import { eventsToLogEntries } from '../events/log-mapper'
import type { EngineInternals } from './engine-internals'
import {
  bindSpaceBeforeGroups,
  buildOwnedFlowNode,
  buildFlowNode,
  canStartNode,
  effectiveOwnerPlayerId,
  enforceCompositeContinuationMandatory,
  isActionStrictlyDoableWithoutBeforeTriggers,
  pendingEnvelopeFromHostNode,
  snapshotCompositeEmit,
  setEngineBlockedPending,
  getNodeDescriptionPreview,
} from './engine-utils'
import { awaitsOnlyCommit, buildDeferredHostNode, canDeclineBranches, canStillStart, outcomeOfContinue, refreshPendingOptions, engineProceed } from './engine-proceed'
import { choiceContinuationAnchor, engineResolveChoice } from './engine-resolve'
import { getCardEffect } from '../cards/card-effects'
import { resolveChoiceSourceCard } from './nodes/interaction-helpers'
import { isPendingChoiceValueAllowed, pendingEnvelopeChoices } from './pending-validation'
import { isProtectedActionCancel } from './protected-action-cancel'
import { isInjectedAnytimeActionContext, tagInjectedAnytimeFlow } from './action-context-flags'
import { preserveContinuationEventScopes } from './continuation-events'
import { actionSpaceQueryContext, startedSpaceBeforeHosts, wrapSpaceUse } from './space-use-nodes'

type InterruptedPrompt = { host: EngineNode; hostId: string; actionId?: string; returned: boolean }

type EngineDeps = {
  registry: ActionRegistry
  hooks: HookDispatcher
  log: LogStore
  requireRootCompletion?: boolean
}

type EngineContext = {
  actionHooks: ActionExecutionContext['actionHooks']
  state: GameState
  player: PlayerState
  space: ActionSpace
  continuationOwnerPlayerId?: string
  canUseAnytimeAction?: () => boolean
  reportProtectedObservation?: (observation: ProtectedObservation) => void
  emitPrivateEvent?: ActionExecutionContext['emitPrivateEvent']
}

export type MandatoryContinuationProbe = {
  hostId: string
  nodeId: string
  actionId: string
  ownerPlayerId: string
  parentHostId?: string
  strictDoable: boolean
}

type MutableNodeState = EngineNode & {
  setState?: (state: 'ready' | 'resolved' | 'blocked') => void
}

const cloneSnapshotValue = <T>(value: T): T => {
  try {
    return JSON.parse(JSON.stringify(value)) as T
  } catch (cause) {
    throw new Error('Cannot clone engine snapshot value', { cause })
  }
}

const withLiveDefinition = (clone: ActionSpace, live: ActionSpace | undefined): ActionSpace =>
  live ? { ...live, ...clone } : clone

const cloneProbeState = (state: GameState): GameState => {
  const clone = cloneSnapshotValue(state)
  const live = new Map(state.actionSpaces.map((space) => [space.id, space]))
  clone.actionSpaces = clone.actionSpaces.map((space) => withLiveDefinition(space, live.get(space.id)))
  return clone
}

const cloneEventLogDerivations = (
  derivations: EngineInternals['eventLogDerivations'],
): EngineInternals['eventLogDerivations'] =>
  derivations.map((entry) => ({
    events: entry.events.map((event) => cloneSnapshotValue(event)),
    result: cloneSnapshotValue(entry.result),
  }))

type InternalChildResultsSnapshot = Array<{
  hostNodeId: string
  results: Record<string, ActionExecutionResult>
}>

const cloneInternalChildResults = (
  results: EngineInternals['internalChildResults'],
): InternalChildResultsSnapshot =>
  [...results.entries()].map(([hostNodeId, hostResults]) => ({
    hostNodeId,
    results: cloneSnapshotValue(hostResults),
  }))

const restoreInternalChildResults = (
  snapshot?: InternalChildResultsSnapshot,
): EngineInternals['internalChildResults'] =>
  new Map((snapshot ?? []).map((entry) => [
    entry.hostNodeId,
    cloneSnapshotValue(entry.results),
  ]))

const setNodeState = (
  node: EngineNode,
  state: 'ready' | 'resolved' | 'blocked',
): void => {
  const mutable = node as MutableNodeState
  if (mutable.setState) {
    mutable.setState(state)
    return
  }
  if (state === 'resolved') node.resolve()
}

const nextCounterValueFromIds = (nodes: EngineNode[]): number =>
  nodes.reduce((next, node) => {
    const match = node.id.match(/-(\d+)$/)
    if (!match) return next
    const parsed = Number(match[1])
    return Number.isSafeInteger(parsed) ? Math.max(next, parsed + 1) : next
  }, 0)

const restoreSharedCursorData = (node: EngineNode, data: Record<string, unknown>): void => {
  if (typeof data.ownerPlayerId === 'string') node.ownerPlayerId = data.ownerPlayerId
  if (typeof data.primaryBodyId === 'string') node.primaryBodyId = data.primaryBodyId
  if (data.reactionPhase === 'immediatelyAfter' || data.reactionPhase === 'after') node.reactionPhase = data.reactionPhase
  if (typeof data.completionBarrier === 'boolean') node.completionBarrier = data.completionBarrier
  const labeledNode = node as EngineNode & {
    choiceLabelKey?: string
    choiceLabelParams?: Record<string, unknown>
  }
  if (typeof data.choiceLabelKey === 'string') {
    labeledNode.choiceLabelKey = data.choiceLabelKey
  }
  if (data.choiceLabelParams && typeof data.choiceLabelParams === 'object') {
    labeledNode.choiceLabelParams = data.choiceLabelParams as Record<string, unknown>
  }
  if (typeof data.optional === 'boolean') node.optional = data.optional
  if (typeof data.optionalActive === 'boolean') node.optionalActive = data.optionalActive
  if (typeof data.requiresExplicitChoice === 'boolean') node.requiresExplicitChoice = data.requiresExplicitChoice
  if (typeof data.optionalPromptKey === 'string') {
    node.optionalPromptKey = data.optionalPromptKey as PromptKey
  }
  if (data.anytimeWindow && typeof data.anytimeWindow === 'object') {
    node.anytimeWindow = data.anytimeWindow as EngineNode['anytimeWindow']
  }
  if (typeof data.beforeAnytimeAvailable === 'boolean') node.beforeAnytimeAvailable = data.beforeAnytimeAvailable
  if (typeof data.continuationParentHostNodeId === 'string') node.continuationParentHostNodeId = data.continuationParentHostNodeId
  if (typeof data.continuationHostId === 'string') node.continuationHostId = data.continuationHostId
  if (typeof data.mandatory === 'boolean') node.mandatory = data.mandatory
  if (data.pending && typeof data.pending === 'object') {
    node.setPending(data.pending as PendingEnvelope)
  }
}

const restoreTreeFromCursor = (cursors: NodeCursor[]): EngineNode | null => {
  if (cursors.length === 0) return null
  const byId = new Map(cursors.map((cursor) => [cursor.id, cursor]))
  const referenced = new Set<string>()
  for (const cursor of cursors) {
    const childrenIds = cursor.data.childrenIds
    if (Array.isArray(childrenIds)) {
      childrenIds.forEach((id) => {
        if (typeof id === 'string') referenced.add(id)
      })
    }
    if (typeof cursor.data.childId === 'string') referenced.add(cursor.data.childId)
  }
  const rootCursor = cursors.find((cursor) => !referenced.has(cursor.id)) ?? cursors[0]
  if (!rootCursor) return null
  const built = new Map<string, EngineNode>()

  const build = (id: string): EngineNode | null => {
    const cached = built.get(id)
    if (cached) return cached
    const cursor = byId.get(id)
    if (!cursor) return null
    const data = cursor.data
    const buildChildren = (): EngineNode[] => {
      const childrenIds = Array.isArray(data.childrenIds) ? data.childrenIds : []
      return childrenIds
        .map((childId) => (typeof childId === 'string' ? build(childId) : null))
        .filter((child): child is EngineNode => child !== null)
    }

    let node: EngineNode
    switch (cursor.type as string) {
      case 'action': {
        const action = new ActionNode(
          cursor.id,
          data.actionId as string,
          data.sourceCard as string | undefined,
          data.params as ActionNode['params'],
          data.choiceLabelKey as string | undefined,
          data.choiceLabelParams as Record<string, unknown> | undefined,
          data.actionContext as Record<string, unknown> | undefined,
          data.effectPreview as ActionNode['effectPreview'],
          data.internalHostNodeId as string | undefined,
          data.internalResultKey as string | undefined,
          data.internalPaymentInfoFrom as string | undefined,
        )
        if (data.resolvedReplacement && typeof data.resolvedReplacement === 'object') {
          const replacement = data.resolvedReplacement as NonNullable<ActionNode['resolvedReplacement']>
          if (typeof replacement.actionId === 'string') {
            action.resolvedReplacement = {
              actionId: replacement.actionId,
              sourceCard: typeof replacement.sourceCard === 'string' ? replacement.sourceCard : undefined,
              ...(Array.isArray(replacement.deferredAlternatives)
                ? { deferredAlternatives: replacement.deferredAlternatives } : {}),
            }
          }
        }
        action.expandFlow = data.expandFlow === true ? true : undefined
        action.actionSpaceUse = data.actionSpaceUse as ActionNode['actionSpaceUse']
        if (data.expandFlowIdStyle === 'session' || data.expandFlowIdStyle === 'flow') {
          action.expandFlowIdStyle = data.expandFlowIdStyle
        }
        action.beforePhaseResolved = data.beforePhaseResolved === true
        action.bodyStarted = data.bodyStarted === true
        action.selectedBranchChoice = typeof data.selectedBranchChoice === 'string' ? data.selectedBranchChoice : undefined
        action.emittedRequest = data.emittedRequest as InteractionRequest | undefined
        action.deferredHostResult = data.deferredHostResult as ActionExecutionResult | undefined
        action.deferredAfterHostCommitChildren = data.deferredAfterHostCommitChildren as ActionNode['deferredAfterHostCommitChildren']
        action.deferredAfterHostChildren = data.deferredAfterHostChildren as ActionNode['deferredAfterHostChildren']
        action.deferredHostCommitCompleted = data.deferredHostCommitCompleted as boolean | undefined
        action.deferredHostTransactionEvents = data.deferredHostTransactionEvents as ActionNode['deferredHostTransactionEvents']
        action.deferredHostActionEvents = data.deferredHostActionEvents as ActionNode['deferredHostActionEvents']
        action.ownActionEvents = data.ownActionEvents as ActionNode['ownActionEvents']
        action.deferredHostTriggerSnapshot = data.deferredHostTriggerSnapshot as ActionNode['deferredHostTriggerSnapshot']
        action.deferredHostChoice = data.deferredHostChoice as string | undefined
        action.deferredHostResultTargetNodeId = data.deferredHostResultTargetNodeId as string | undefined
        action.deferredHostResultKey = data.deferredHostResultKey as string | undefined
        node = action
        break
      }
      case 'sequence': {
        const sequence = new SequenceNode(cursor.id, buildChildren())
        sequence.anytimeActionId = typeof data.anytimeActionId === 'string' ? data.anytimeActionId : undefined
        sequence.anytimeSourceCard = typeof data.anytimeSourceCard === 'string' ? data.anytimeSourceCard : undefined
        sequence.anytimeActivation = data.anytimeActivation === undefined ? undefined : parseAnytimeActivation(data.anytimeActivation)
        sequence.completion = data.completion as SequenceNode['completion']
        sequence.completionPhase = data.completionPhase as SequenceNode['completionPhase']
        node = sequence
        break
      }
      case 'parallel': {
        const parallel = new ParallelNode(cursor.id, buildChildren())
        if (data.mode === 'trigger-select') parallel.mode = 'trigger-select'
        parallel.resolveAfterSelection = data.resolveAfterSelection === true
        parallel.autoSelectSoleInitialTrigger = data.autoSelectSoleInitialTrigger === true
        parallel.autoResolveIndependent = typeof data.autoResolveIndependent === 'boolean'
          ? data.autoResolveIndependent
          : undefined
        parallel.selectedChildId = typeof data.selectedChildId === 'string'
          ? data.selectedChildId
          : null
        parallel.triggerOwnerPlayerId = typeof data.triggerOwnerPlayerId === 'string'
          ? data.triggerOwnerPlayerId
          : undefined
        parallel.triggerChildren = Array.isArray(data.triggerChildren)
          ? data.triggerChildren as ParallelNode['triggerChildren']
          : []
        parallel.emittedChoices = (data.emittedChoices as ActionChoiceOption[] | undefined) ?? []
        parallel.emittedPromptKey = data.emittedPromptKey as PromptKey | undefined
        parallel.emittedPromptParams = data.emittedPromptParams as Record<string, unknown> | undefined
        parallel.emittedRequest = data.emittedRequest as InteractionRequest | undefined
        node = parallel
        break
      }
      case 'or': {
        const or = new OrNode(cursor.id, buildChildren(), data.promptKey as PromptKey | undefined)
        or.selectedChildId = typeof data.selectedChildId === 'string' ? data.selectedChildId : null
        or.emittedChoices = (data.emittedChoices as ActionChoiceOption[] | undefined) ?? []
        or.emittedPromptKey = data.emittedPromptKey as PromptKey | undefined
        or.emittedPromptParams = data.emittedPromptParams as Record<string, unknown> | undefined
        or.emittedRequest = data.emittedRequest as InteractionRequest | undefined
        or.pendingActionId = data.pendingActionId as string | null | undefined
        or.pendingContextSnapshot = data.pendingContextSnapshot as OrNode['pendingContextSnapshot']
        node = or
        break
      }
      case 'xor': {
        const xor = new XorNode(cursor.id, buildChildren(), data.promptKey as PromptKey | undefined)
        xor.selectedChildId = typeof data.selectedChildId === 'string'
          ? data.selectedChildId
          : null
        xor.replacementOriginalNodeId = typeof data.replacementOriginalNodeId === 'string' ? data.replacementOriginalNodeId : undefined
        xor.replacementSourceCards = data.replacementSourceCards as XorNode['replacementSourceCards']
        xor.emittedChoices = (data.emittedChoices as ActionChoiceOption[] | undefined) ?? []
        xor.emittedPromptKey = data.emittedPromptKey as PromptKey | undefined
        xor.emittedPromptParams = data.emittedPromptParams as Record<string, unknown> | undefined
        xor.emittedRequest = data.emittedRequest as InteractionRequest | undefined
        xor.pendingActionId = data.pendingActionId as string | null | undefined
        xor.pendingContextSnapshot = data.pendingContextSnapshot as XorNode['pendingContextSnapshot']
        node = xor
        break
      }
      default:
        return null
    }

    restoreSharedCursorData(node, data)
    setNodeState(node, cursor.state)
    built.set(id, node)
    return node
  }

  return build(rootCursor.id)
}

const unstartedMandatoryNodes = (
  tree: EngineTree,
  admits: (node: ActionNode | OrNode | XorNode) => boolean,
): Array<ActionNode | OrNode | XorNode> =>
  tree.allNodes()
    .filter((node): node is ActionNode | OrNode | XorNode => {
      if (!node.mandatory || node.getState() !== 'ready') return false
      if (node instanceof ActionNode) return !node.bodyStarted
      if (node instanceof OrNode && node.canFinish()) return false
      return (node instanceof OrNode || node instanceof XorNode) && !node.selectedChildId
    })
    .filter(admits)
    .filter((node) => {
      let current: EngineNode | null = node
      while (current) {
        if (current.optional === true && current.optionalActive === false) return false
        const parent = tree.findParent(current.id)
        if ((parent instanceof OrNode || parent instanceof XorNode) && parent.selectedChildId !== current.id) return false
        current = parent
      }
      return true
    })

const isBeforeAnytimeWindow = (node: EngineNode): boolean =>
  node.getPending()?.syntheticKind === 'before-action-anytime'

const holdsRequiredPrompt = (node: EngineNode): boolean => {
  const pending = node.getPending()
  if (node.getState() === 'resolved' || !pending || pending.alreadySatisfied) return false
  if (node instanceof ActionNode) return node.bodyStarted || isBeforeAnytimeWindow(node)
  return (node instanceof OrNode || node instanceof XorNode) && !canDeclineBranches(node)
}

export class Engine {
  private tree: EngineTree
  private registry: ActionRegistry
  private hooks: HookDispatcher
  private log: LogStore
  private events = new EventStore()
  private eventLogDerivations: EngineInternals['eventLogDerivations'] = []
  private internalChildResults: EngineInternals['internalChildResults'] = new Map()
  private _pendingNodeIdRef: { value: string | null } = { value: null }
  private _counterRef: { value: number } = { value: 0 }

  static fromRoot(root: EngineNode, deps: EngineDeps): Engine {
    if (deps.requireRootCompletion) enforceCompositeContinuationMandatory(root)
    return new Engine({ tree: new EngineTree(root), ...deps })
  }

  static fromFlow(flow: ActionFlow, deps: EngineDeps, ownerPlayerId?: string): Engine {
    const engine = new Engine({
      tree: new EngineTree(new SequenceNode('flow-root-placeholder', [])),
      ...deps,
    })
    engine.tree.root = buildFlowNode(engine._internals(), flow, ownerPlayerId, undefined, 'session')
    if (deps.requireRootCompletion) enforceCompositeContinuationMandatory(engine.tree.root)
    return engine
  }

  describe(context: ActionExecutionContext): ChoiceDescriptionPreview | undefined {
    return getNodeDescriptionPreview(this.tree.root, this.registry, { ...context, actionHooks: this.hooks.actionHooks })
  }

  static describeFlow(flow: ActionFlow, registry: ActionRegistry, context: ActionExecutionContext): ChoiceDescriptionPreview | undefined {
    const root = buildFlowNode({ registry, counterRef: { value: 0 } }, flow, context.player.id, undefined, 'session')
    return getNodeDescriptionPreview(root, registry, context)
  }

  static fromAction(actionId: string, deps: EngineDeps, ownerPlayerId?: string): Engine {
    const action = deps.registry.get(actionId)
    const actionNode = new ActionNode(`action-${actionId}`, actionId)
    if (action?.flow) {
      actionNode.expandFlow = true
      actionNode.expandFlowIdStyle = 'session'
      actionNode.ownerPlayerId = ownerPlayerId
      return Engine.fromRoot(actionNode, deps)
    }
    const root = action?.resolveChoice
      ? new SequenceNode(`seq-${actionId}`, [actionNode])
      : actionNode
    return Engine.fromRoot(root, deps)
  }

  static fromActionSpace(actionId: string, deps: EngineDeps, ownerPlayerId?: string, use: NonNullable<ActionExecutionContext['actionSpaceUse']> = { newPlacement: true }): Engine {
    const node = new ActionNode(`action-${actionId}`, actionId)
    node.expandFlow = true
    node.expandFlowIdStyle = 'session'
    node.ownerPlayerId = ownerPlayerId
    return Engine.fromRoot(wrapSpaceUse(`space-use-${actionId}`, node, actionId, use, ownerPlayerId, undefined, true), deps)
  }

  static fromPendingEnvelope(
    envelope: PendingEnvelope,
    deps: EngineDeps,
    ownerPlayerId?: string,
  ): Engine {
    const root = new ActionNode(envelope.hostNodeId, INTERACTION_ONLY_ACTION_ID)
    root.ownerPlayerId = ownerPlayerId
    root.setPending({
      ...envelope,
      hostNodeId: root.id,
      pendingActionId: INTERACTION_ONLY_ACTION_ID,
      ownerNodeId: envelope.ownerNodeId ?? null,
      effectiveOwnerPlayerId: envelope.effectiveOwnerPlayerId ?? ownerPlayerId,
      syntheticKind: envelope.syntheticKind ?? 'interaction-only',
    })
    return Engine.fromRoot(root, deps)
  }

  static fromBuiltNodes(
    deps: EngineDeps,
    build: (internals: EngineInternals) => EngineNode[],
  ): Engine | null {
    const staging = new Engine({
      tree: new EngineTree(new SequenceNode('built-nodes-placeholder', [])),
      ...deps,
    })
    const nodes = build(staging._internals())
    if (nodes.length === 0) return null
    const root = nodes.length === 1 ? nodes[0]! : new SequenceNode('built-nodes-seq', nodes)
    return Engine.fromRoot(root, deps)
  }

  _internals(): EngineInternals {
    return {
      tree: this.tree,
      registry: this.registry,
      hooks: this.hooks,
      log: this.log,
      events: this.events,
      eventLogDerivations: this.eventLogDerivations,
      internalChildResults: this.internalChildResults,
      counterRef: this._counterRef,
      pendingNodeIdRef: this._pendingNodeIdRef,
    }
  }
  peekPendingEnvelope(): PendingEnvelope | null {
    const pendingNode = this._pendingNodeIdRef.value
      ? this.tree.findNodeById(this._pendingNodeIdRef.value)
      : null
    const pendingEnvelope = pendingEnvelopeFromHostNode(pendingNode)
    if (pendingEnvelope) return pendingEnvelope

    for (const node of this.tree.allNodes()) {
      const explicitPending = node.getPending()
      if (explicitPending) return explicitPending
    }
    return null
  }

  getPendingBlockedAnytimeIds(): string[] {
    return this.tree.allNodes().flatMap((node) => node.getState() === 'resolved'
      ? [] : node.getPending()?.request.blockedAnytimeIds ?? [])
  }

  peekPendingHost(): EngineNode | null {
    const pendingNode = this._pendingNodeIdRef.value
      ? this.tree.findNodeById(this._pendingNodeIdRef.value)
      : null
    if (pendingEnvelopeFromHostNode(pendingNode)) return pendingNode

    return this.tree.allNodes().find((node) => node.getPending() !== null) ?? null
  }

  interruptedPrompts(): InterruptedPrompt[] {
    const next = this.tree.nextUnresolved()
    return this.tree.allNodes()
      .filter(host => holdsRequiredPrompt(host) && (host !== next || isBeforeAnytimeWindow(host)))
      .map(host => ({
        host,
        hostId: continuationHostIdOf(host),
        actionId: host instanceof ActionNode ? host.actionId : undefined,
        returned: host === next,
      }))
  }

  refreshPendingOptions(context: EngineContext, host: EngineNode): ActionChoiceOption[] | undefined {
    return refreshPendingOptions(this._internals(), context, host)
  }

  canStillStart(context: EngineContext, host: EngineNode): boolean {
    return canStillStart(this._internals(), context, host)
  }

  outcomeOfContinue(context: EngineContext, host: EngineNode): ReturnType<typeof outcomeOfContinue> {
    return outcomeOfContinue(this._internals(), context, host)
  }

  peekNextUnresolvedNodeId(): string | null {
    return this.tree.nextUnresolved()?.id ?? null
  }

  peekNextDriverStep(): {
    nextNodeId: string | null
    activeActionContext?: Record<string, unknown>
  } {
    const nextNode = this.tree.nextUnresolved()
    return {
      nextNodeId: nextNode?.id ?? null,
      ...(nextNode instanceof ActionNode ? { activeActionContext: nextNode.actionContext } : {}),
    }
  }

  deferPendingActionCompletion(): string | null {
    const pendingHost = this.peekPendingHost()
    if (!(pendingHost instanceof ActionNode)) return null
    const actionId = pendingHost.resolvedReplacement?.actionId ?? pendingHost.actionId
    const result: ActionExecutionResult = { type: 'ok' }
    const deferredHostNode = buildDeferredHostNode(
      this._internals(),
      pendingHost,
      result,
      actionId,
      {
        sourceCard: pendingHost.resolvedReplacement?.sourceCard ?? pendingHost.sourceCard,
        params: pendingHost.params,
        actionContext: pendingHost.actionContext,
      },
      pendingHost.deferredHostTransactionEvents ?? [],
      pendingHost.deferredHostActionEvents ?? [],
    )
    pendingHost.clearPending()
    pendingHost.emittedRequest = undefined
    pendingHost.resolve(result)
    this.tree.insertAfter(pendingHost.id, [deferredHostNode])
    return actionId
  }

  hasPendingHostRequiringExternalResolution(pendingActionCanResolve: boolean): boolean {
    const pendingHost = this.peekPendingHost()
    return pendingHost?.getPending() !== null &&
      !(pendingHost instanceof OrNode) &&
      !(pendingHost instanceof XorNode) &&
      !pendingActionCanResolve
  }

  flushEventTransaction(context: EngineContext): void {
    const windowOpen = this.tree.allNodes().some(isBeforeAnytimeWindow)
    if (!windowOpen) this.events.releaseHeld()
    const snapshot = this.events.snapshot()
    if (!snapshot.inTransaction || snapshot.transactionEvents.length === 0) return
    context.state.events ??= []
    context.state.nextEventSeq ??= 1
    const committed = this.events.commitTransaction(context.state)
    if (windowOpen) this.events.hold(committed)
    preserveContinuationEventScopes(this._internals(), committed)
    this.eventLogDerivations = []
    const playerNames = Object.fromEntries(
      context.state.players.map((player) => [player.id, player.name]),
    )
    const actionNames = Object.fromEntries([
      ...context.state.actionSpaces.map((space) => [space.id, space.nameKey] as const),
      ...[...this.registry.values()].map((action) => [action.id, action.nameKey] as const),
    ])
    const entries = eventsToLogEntries(committed, { playerNames, actionNames })
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      this.log.append(entries[index]!)
    }
  }

  getEffectiveOwnerPlayerId(
    nodeId: string,
    frameOwnerPlayerId?: string,
  ): string | undefined {
    return effectiveOwnerPlayerId(this._internals(), nodeId, frameOwnerPlayerId)
  }

  pendingBeforeResponse(hostId: string, responderId: string) {
    for (const node of this.tree.allNodes()) {
      const pending = node.getPending()
      if (!node.mandatory || !pending || continuationParentHostIdOf(this.tree, node) !== hostId) continue
      if ((pending.effectiveOwnerPlayerId ?? this.getEffectiveOwnerPlayerId(node.id)) !== responderId) continue
      for (let branch: EngineNode | null = node; branch; branch = this.tree.findParent(branch.id)) {
        if (branch.optional && branch.optionalActive && branch.getState() !== 'resolved') {
          return { offerId: branch.id, stepId: node.id }
        }
      }
    }
  }

  probeMandatoryContinuations(
    state: GameState,
    space: ActionSpace,
    frameOwnerPlayerId: string,
    options: {
      handoff?: boolean
      protectedObservations?: readonly ProtectedObservation[]
      activeHostIds?: ReadonlySet<string>
    } = {},
  ): MandatoryContinuationProbe[] {
    const startedHosts = options.handoff ? startedSpaceBeforeHosts(this.tree) : undefined
    const ownerOf = (node: EngineNode) => effectiveOwnerPlayerId(this._internals(), node.id, frameOwnerPlayerId) ?? frameOwnerPlayerId
    const hasNewObservation = (ownerId: string) =>
      options.protectedObservations?.some(observation => !observation.knownToPlayerIds?.includes(ownerId)) === true
    const nodes = unstartedMandatoryNodes(this.tree, (node) => {
      if (node.getPending()?.alreadySatisfied || awaitsOnlyCommit(this._internals(), node)) return false
      if (options.activeHostIds?.has(continuationHostIdOf(node))) return true
      if (node instanceof ActionNode && (node.beforePhaseResolved || (node.actionSpaceUse && startedHosts?.has(node.id)))) return true
      return hasNewObservation(ownerOf(node))
    })
    const payments = options.protectedObservations?.length
      ? nodes.filter((node): node is ActionNode => node instanceof ActionNode &&
          (node.resolvedReplacement?.actionId ?? node.actionId) === 'pay')
      : []
    return nodes.map((node) => {
      const actionNode = node instanceof ActionNode ? node : undefined
      const ownerPlayerId = ownerOf(node)
      const clonedState = cloneProbeState(state)
      const player = clonedState.players.find((entry) => entry.id === ownerPlayerId)
      const targetSpaceId = typeof actionNode?.actionContext?.targetSpaceId === 'string'
        ? actionNode.actionContext.targetSpaceId
        : space.id
      const clonedSpace = clonedState.actionSpaces.find((entry) => entry.id === targetSpaceId)
        ?? withLiveDefinition(cloneSnapshotValue(space), space)
      const transactionEvents = cloneSnapshotValue(this.events.currentTransactionEvents())
      const context = player ? {
        ...cloneSnapshotValue(actionSpaceQueryContext(node)),
        actionHooks: this.hooks.actionHooks,
        state: clonedState,
        player,
        space: clonedSpace,
        params: actionNode?.params ? cloneSnapshotValue(actionNode.params) : undefined,
        sourceCard: actionNode?.resolvedReplacement?.sourceCard ?? actionNode?.sourceCard,
        actionContext: {
          ...(actionNode?.actionContext ? cloneSnapshotValue(actionNode.actionContext) : {}),
          ...(actionNode?.resolvedReplacement ? { checkedReplaceAction: true } : {}),
          skipBeforeTriggers: true,
        },
        transactionEvents,
        eventQuery: createEventQuery(transactionEvents),
      } : undefined
      const hostId = continuationHostIdOf(node)
      const parentHostId = continuationParentHostIdOf(this.tree, node)
      const paymentsCovered = !hasNewObservation(ownerPlayerId) || payments.every(payment =>
        continuationParentHostIdOf(this.tree, payment) !== hostId || ownerOf(payment) !== ownerPlayerId ||
        (!!player && applyFixedPaymentToProbe(clonedState, player, payment.params)),
      )
      const strictDoable = paymentsCovered && !!context && (actionNode
        ? isActionStrictlyDoableWithoutBeforeTriggers(this._internals(), context, actionNode.resolvedReplacement?.actionId ?? actionNode.actionId)
        : canStartNode(this._internals(), context, node))
      return {
        hostId,
        nodeId: node.id,
        actionId: actionNode?.actionId ?? space.id,
        ownerPlayerId,
        ...(parentHostId ? { parentHostId } : {}),
        strictDoable,
      }
    })
  }

  hasUnstartedMandatoryStep(
    frameOwnerPlayerId: string,
    playerId: string,
    { outsideAnytimeActivationId, excludeHostIds }: {
      outsideAnytimeActivationId?: string
      excludeHostIds?: ReadonlySet<string>
    } = {},
  ): boolean {
    return unstartedMandatoryNodes(this.tree, (node) => {
      if (excludeHostIds?.has(continuationHostIdOf(node))) return false
      if ((effectiveOwnerPlayerId(this._internals(), node.id, frameOwnerPlayerId) ?? frameOwnerPlayerId) !== playerId) return false
      if (outsideAnytimeActivationId === undefined) return true
      for (let current: EngineNode | null = node; current; current = this.tree.findParent(current.id)) {
        if (current instanceof SequenceNode && current.anytimeActivation?.id === outsideAnytimeActivationId) return false
      }
      return true
    }).length > 0
  }

  injectBeforeFlows(
    flows: ActionFlow[],
    ctx?: EngineContext,
    ownerPlayerId = ctx?.player.id,
  ): void {
    if (flows.length === 0) return
    const internals = this._internals()
    const flowNodes = flows.map((flow) => ownerPlayerId
      ? buildOwnedFlowNode(internals, flow, ownerPlayerId)
      : buildFlowNode(internals, flow))
    if (!ctx) flowNodes.forEach(enforceCompositeContinuationMandatory)
    const nextUnresolved = this.tree.nextUnresolved()
    const refreshTriggerSelection = nextUnresolved instanceof ParallelNode
      && nextUnresolved.mode === 'trigger-select' && nextUnresolved.selectedChildId === null
    if (!ctx && nextUnresolved && nextUnresolved.getPending() !== null
      && (refreshTriggerSelection || (nextUnresolved.requiresExplicitChoice === true
        && (nextUnresolved instanceof OrNode || nextUnresolved instanceof XorNode
          || (nextUnresolved.optional === true && nextUnresolved.optionalActive === false))))) {
      nextUnresolved.clearPending()
      if (nextUnresolved instanceof OrNode || nextUnresolved instanceof XorNode || nextUnresolved instanceof ParallelNode) {
        nextUnresolved.emittedChoices = []
        nextUnresolved.emittedRequest = undefined
        nextUnresolved.emittedPromptKey = undefined
        nextUnresolved.emittedPromptParams = undefined
        if (!(nextUnresolved instanceof ParallelNode)) {
          nextUnresolved.pendingContextSnapshot = undefined
          nextUnresolved.pendingActionId = undefined
        }
      }
      if (this._pendingNodeIdRef.value === nextUnresolved.id) this._pendingNodeIdRef.value = null
    }
    if (ctx && nextUnresolved) {
      enforceCompositeContinuationMandatory(nextUnresolved)
      nextUnresolved.beforeAnytimeAvailable = true
      if (nextUnresolved instanceof ActionNode && nextUnresolved.actionSpaceUse) {
        bindSpaceBeforeGroups(flowNodes, nextUnresolved)
      }
    }
    if (nextUnresolved) {
      this.tree.insertBefore(nextUnresolved.id, flowNodes)
    } else {
      this.tree.root = new SequenceNode(
        `prepend-root-${this._counterRef.value++}`,
        [...flowNodes, this.tree.root],
      )
    }
    if (!ctx) return
    const injectedIds = new Set(flowNodes.map((n) => n.id))
    let safety = flowNodes.length * 3
    while (safety-- > 0) {
      const next = this.tree.nextUnresolved()
      if (!next || !injectedIds.has(next.id)) break
      if (next.ownerPlayerId && next.ownerPlayerId !== ctx.player.id) break
      const step = this.proceed(ctx)
      if (step.type !== 'ok') break
    }
  }

  getActiveAnytimeActivation() {
    const node = this.tree.allNodes().filter((candidate): candidate is SequenceNode =>
      candidate instanceof SequenceNode && candidate.anytimeActionId !== undefined &&
      !candidate.isResolved() && hasStartedDescendant(candidate),
    ).at(-1)
    return node?.anytimeActivation
      ? { ...node.anytimeActivation, ownerPlayerId: node.ownerPlayerId } : undefined
  }

  getActiveAnytimeActionIds(playerId: string): string[] {
    return this.tree.allNodes().flatMap((node) =>
      node instanceof SequenceNode && node.anytimeActionId &&
      node.ownerPlayerId === playerId && !node.isResolved() && hasStartedDescendant(node)
        ? [node.anytimeActionId]
        : [],
    )
  }

  snapshot() {
    const nodes = this.tree.allNodes()
    const nodeStates = nodes.map((node) => ({
      id: node.id,
      state: node.getState(),
    }))
    const pendingData = nodes
      .map((node) => {
        const pending = node.getPending()
        return pending ? { nodeId: node.id, pending } : null
      })
      .filter((item): item is { nodeId: string; pending: PendingEnvelope } => item !== null)
    return {
      treeCursor: nodes.map((node) => (node as EngineNode & { toCursor: () => NodeCursor }).toCursor()),
      nodeStates,
      pendingData,
      compositeEmit: snapshotCompositeEmit(this._internals()),
      internalChildResults: cloneInternalChildResults(this.internalChildResults),
      eventTransaction: this.events.snapshot(),
      eventLogDerivations: cloneEventLogDerivations(this.eventLogDerivations),
      nodeCounter: this._counterRef.value,
    }
  }

  offerBeforeAnytimeWindow(nodeId: string, alreadySatisfied?: true): boolean {
    const node = this.tree.findNodeById(nodeId)
    if (!node || node.beforeAnytimeAvailable === false || (node instanceof ActionNode && node.bodyStarted)) return false
    node.beforeAnytimeAvailable = false
    const options = [{ value: 'continue', labelKey: 'ui.interactionContinue' }]
    node.setPending({
      hostNodeId: node.id,
      request: { kind: 'choice', options },
      choices: options,
      promptKey: 'ui.interactionBeforeAnytime',
      syntheticKind: 'before-action-anytime',
      ...(alreadySatisfied ? { alreadySatisfied } : {}),
      ownerNodeId: null,
    })
    this._pendingNodeIdRef.value = node.id
    return true
  }

  setEngineBlockedPending(nodeId: string, actionId: string): boolean {
    return setEngineBlockedPending(this._internals(), nodeId, actionId)
  }

  restore(snapshot: {
    treeCursor?: NodeCursor[]
    nodeStates: {
      id: string
      state: 'ready' | 'resolved' | 'blocked'
    }[]
    pendingData?: {
      nodeId: string
      pending: PendingEnvelope
    }[]
    compositeEmit?: {
      nodeId: string
      promptKey?: PromptKey
      promptParams?: Record<string, unknown>
      options: ActionChoiceOption[]
      request?: InteractionRequest
    } | null
    internalChildResults?: InternalChildResultsSnapshot
    eventTransaction?: ReturnType<Engine['events']['snapshot']>
    eventLogDerivations?: EngineInternals['eventLogDerivations']
    nodeCounter?: number
  }) {
    this.internalChildResults = restoreInternalChildResults(snapshot.internalChildResults)
    this.events.restore(snapshot.eventTransaction)
    this.eventLogDerivations = cloneEventLogDerivations(snapshot.eventLogDerivations ?? [])
    const restoredRoot = snapshot.treeCursor ? restoreTreeFromCursor(snapshot.treeCursor) : null
    if (restoredRoot) {
      this.tree.root = restoredRoot
    }
    const nodes = this.tree.allNodes()
    this._counterRef.value = snapshot.nodeCounter ?? Math.max(this._counterRef.value, nextCounterValueFromIds(nodes))
    const nodeMap = new Map(nodes.map((node) => [node.id, node]))
    let explicitPendingNodeId: string | null = null
    for (const entry of snapshot.pendingData ?? []) {
      const node = nodeMap.get(entry.nodeId)
      if (!node) continue
      node.setPending(entry.pending)
      explicitPendingNodeId ??= node.id
    }
    nodes.forEach(restoreCollectContexts)
    snapshot.nodeStates.forEach(({ id, state }) => {
      const node = nodeMap.get(id)
      if (!node) return
      if (
        node instanceof ActionNode ||
        node instanceof OrNode ||
        node instanceof XorNode
      ) {
        node.setState(state)
      }
    })
    const restoredPendingNodeId =
      explicitPendingNodeId ??
      this.tree.allNodes().find((node) => node.getPending() !== null)?.id ??
      null
    this._pendingNodeIdRef.value =
      restoredPendingNodeId ?? snapshot.compositeEmit?.nodeId ?? null

    const compositeEmit = snapshot.compositeEmit ?? null
    if (compositeEmit) {
      const node = nodeMap.get(compositeEmit.nodeId)
      if (node instanceof OrNode || node instanceof XorNode) {
        node.emittedChoices = compositeEmit.options
        node.emittedPromptKey = compositeEmit.promptKey
        node.emittedPromptParams = compositeEmit.promptParams
        node.emittedRequest = compositeEmit.request
      }
      if (node instanceof ParallelNode && node.mode === 'trigger-select') {
        node.emittedChoices = compositeEmit.options
        node.emittedPromptKey = compositeEmit.promptKey
        node.emittedPromptParams = compositeEmit.promptParams
        node.emittedRequest = compositeEmit.request
      }
    }
  }

  constructor(params: EngineDeps & { tree: EngineTree }) {
    this.tree = params.tree
    this.registry = params.registry
    this.hooks = params.hooks
    this.log = params.log
  }

  proceed(context: EngineContext): EngineStepResult {
    const step = engineProceed(this._internals(), { ...context, actionHooks: this.hooks.actionHooks })
    if (step.type !== 'blocked') return step
    const hostId = this.tree.findNodeById(step.nodeId)?.continuationHostId
    return hostId ? { ...step, continuationHostId: hostId } : step
  }

  resolveChoice(
    choice: string,
    context: EngineContext,
    payload?: Record<string, unknown>,
  ): EngineChoiceResult {
    context = { ...context, actionHooks: this.hooks.actionHooks }
    const pending = this.peekPendingEnvelope()
    if (pending?.syntheticKind === 'before-action-anytime') {
      if (choice !== 'continue') return { type: 'fail', errorKey: 'log.action', recoverable: true, disposition: 'rejected-input' }
      this.peekPendingHost()?.clearPending()
      this._pendingNodeIdRef.value = null
      return { type: 'ok' }
    }
    let cardFlow: ActionFlow | void = undefined
    if (pending
      && (pending.request.kind === 'choice' || pending.request.kind === 'select-trigger' || pending.request.kind === 'animal-reorg')
      && isPendingChoiceValueAllowed(pending, choice)
      && !isProtectedActionCancel(pending.pendingActionId, choice)) {
      const sourceCard = resolveChoiceSourceCard(pending.sourceCard, pendingEnvelopeChoices(pending))
      const cardEffect = sourceCard ? getCardEffect(sourceCard) : undefined
      if (sourceCard && cardEffect?.resolveChoice) {
        const snapshot = pending.contextSnapshot as { actionContext?: Record<string, unknown> } | undefined
        cardFlow = cardEffect.resolveChoice(context.state, context.player, choice, {
          sourceCard,
          actionContext: snapshot?.actionContext,
          emitPrivateEvent: context.emitPrivateEvent,
          reportProtectedObservation: context.reportProtectedObservation,
        })
        if (cardFlow) this.insertFlowAfterPendingChoice(cardFlow, context.player.id)
      }
    }
    const result = engineResolveChoice(this._internals(), choice, context, payload)
    return cardFlow && result.type === 'ok'
      ? { ...result, extraData: { ...result.extraData, cardChoiceFollowUp: true } }
      : result
  }

  insertFlowAfterPendingChoice(flow: ActionFlow, ownerPlayerId?: string): void {
    const envelope = this.peekPendingEnvelope()
    const pendingHost = this.peekPendingHost()
    if (!pendingHost) return
    const owner = envelope?.ownerNodeId ? this.tree.findNodeById(envelope.ownerNodeId) : null
    const insertionTargetId = choiceContinuationAnchor(pendingHost, owner)
    const snapshot = envelope?.contextSnapshot as { actionContext?: Record<string, unknown> } | undefined
    if (isInjectedAnytimeActionContext(snapshot?.actionContext)) flow = tagInjectedAnytimeFlow(flow)
    const flowNode = ownerPlayerId
      ? buildOwnedFlowNode(this._internals(), flow, ownerPlayerId)
      : buildFlowNode(this._internals(), flow)
    if (pendingHost.mandatory === true) {
      enforceCompositeContinuationMandatory(flowNode)
    }
    this.tree.insertAfter(insertionTargetId, [flowNode])
  }
}
