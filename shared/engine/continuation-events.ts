import type { GameEvent } from '../contract/events'
import { createEventQuery, type QueryableGameEvent } from '../events/query'
import { isActivateCardActionNode, type ActivateCardActionParams } from './activation-action'
import type { EngineInternals } from './engine-internals'
import { ActionNode } from './nodes/action-node'

const cloneEvent = (event: GameEvent): GameEvent => structuredClone(event)

export function mergeContinuationEvents<T extends QueryableGameEvent>(...frames: Array<readonly T[]>): T[] {
  const seen = new Set<string>()
  return frames.flatMap((frame) => frame.filter((event) => {
    if (!('id' in event) || typeof event.id !== 'string') return true
    if (seen.has(event.id)) return false
    seen.add(event.id)
    return true
  }))
}

export function recordOwnActionEvents(node: ActionNode, events: readonly GameEvent[]): void {
  node.ownActionEvents = mergeContinuationEvents(node.ownActionEvents ?? [], events).map(cloneEvent)
}

export function preserveContinuationEventScopes(int: EngineInternals, committed: readonly GameEvent[]): void {
  if (committed.length === 0) return
  const nodes = int.tree.allNodes()
  for (const node of nodes) {
    if (!isActivateCardActionNode(node) || node.getState() === 'resolved' ||
      node.params.transactionEvents !== undefined ||
      typeof node.params.actionEventStartIndex !== 'number') continue
    node.params.preservedTransactionEvents = mergeContinuationEvents(
      node.params.preservedTransactionEvents ?? [], committed,
    ).map(cloneEvent)
    node.params.preservedActionEvents = mergeContinuationEvents(
      node.params.preservedActionEvents ?? [], committed.slice(node.params.actionEventStartIndex),
    ).map(cloneEvent)
    node.params.actionEventStartIndex = 0
  }
  const pendingHost = nodes.find((node) => node.getPending() !== null)
  for (const node of nodes) {
    if (!(node instanceof ActionNode) || node.getState() === 'resolved' ||
      (node !== pendingHost && node.deferredHostTransactionEvents === undefined)) continue
    const capturedIds = new Set((node.deferredHostTransactionEvents ?? []).map((event) => event.id))
    node.deferredHostActionEvents = mergeContinuationEvents(
      node.deferredHostActionEvents ?? [], committed.filter((event) => !capturedIds.has(event.id)),
    ).map(cloneEvent)
    node.deferredHostTransactionEvents = mergeContinuationEvents(
      node.deferredHostTransactionEvents ?? [], committed,
    ).map(cloneEvent)
  }
}

export function activationEventReadContext<T extends QueryableGameEvent>(
  params: ActivateCardActionParams,
  liveEvents: readonly T[],
) {
  const transactionEvents: Array<T | GameEvent> = params.transactionEvents !== undefined
    ? [...params.transactionEvents]
    : mergeContinuationEvents<T | GameEvent>(params.preservedTransactionEvents ?? [], liveEvents)
  const actionEvents: ReadonlyArray<T | GameEvent> | undefined = params.transactionEvents === undefined && typeof params.actionEventStartIndex === 'number'
    ? mergeContinuationEvents<T | GameEvent>(params.preservedActionEvents ?? [], liveEvents.slice(params.actionEventStartIndex))
    : params.actionEvents
  return {
    transactionEvents,
    actionEvents: actionEvents ? [...actionEvents] : undefined,
    eventQuery: createEventQuery(transactionEvents),
  }
}
