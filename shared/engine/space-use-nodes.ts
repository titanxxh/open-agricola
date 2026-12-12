import type { ActionContext, ActionSpaceUseContext, ActionExecutionContext } from '../contract/types'
import { isActivateCardActionNode, type ActivateCardActionNode } from './activation-action'
import { ActionNode, ParallelNode, SequenceNode } from './nodes'
import type { EngineTree } from './tree'
import type { EngineNode } from './types'
import { wrapPrimaryBody } from './primary-body-nodes'

export function wrapSpaceUse(
  id: string, body: EngineNode, spaceId: string, use: ActionSpaceUseContext,
  playerId?: string, actionContext?: ActionContext, completePlacement = false,
): SequenceNode {
  if (body instanceof ActionNode) body.actionContext = {
    ...body.actionContext,
    sourceLocation: { kind: 'actionSpace', spaceId },
    targetSpaceId: spaceId,
  }
  const scope = wrapPrimaryBody(id, body, {
    kind: 'space-use', spaceId, playerId, use, actionContext, completePlacement,
    sourceCard: body instanceof ActionNode ? body.sourceCard : undefined,
    succeeded: false, actionEvents: [],
  }, playerId)
  if (body instanceof ActionNode) body.actionSpaceUse = use
  return scope
}

function retainedSpaceBeforeHost(tree: EngineTree, activation: ActivateCardActionNode): string | undefined {
  const parent = tree.findParent(activation.id)
  const group = parent instanceof ParallelNode && parent.mode === 'trigger-select' ? parent : activation
  const sequence = group === activation ? parent : tree.findParent(group.id)
  if (!(sequence instanceof SequenceNode)) return
  const siblings = new Set(sequence.children.slice(sequence.children.indexOf(group) + 1).map(child => child.id))
  const { beforeSpaceId, triggerPlayerId, actionSpaceUse } = activation.params
  return tree.allNodes().find(node =>
    node instanceof ActionNode && node.actionSpaceUse && node.actionId === beforeSpaceId &&
    (!actionSpaceUse?.useId || node.actionSpaceUse.useId === actionSpaceUse.useId) &&
    (!triggerPlayerId || !node.ownerPlayerId || node.ownerPlayerId === triggerPlayerId) &&
    (siblings.has(node.id) || (node.primaryBodyId && siblings.has(node.primaryBodyId))),
  )?.id
}

export function startedSpaceBeforeHosts(tree: EngineTree): Set<string> {
  const hosts = new Set<string>()
  for (const node of tree.allNodes()) {
    if (!isActivateCardActionNode(node) || !node.params?.beforeSpaceId) continue
    if (!node.isResolved() && tree.findParent(node.id)?.getPending()?.request.kind !== 'select-trigger') continue
    const hostId = node.params.beforeHostNodeId ?? retainedSpaceBeforeHost(tree, node)
    if (hostId) hosts.add(hostId)
  }
  return hosts
}

function firstRequiredEntry(node: EngineNode): EngineNode | undefined {
  if (!(node instanceof SequenceNode || node instanceof ParallelNode)) return node
  for (const child of node.children) {
    if (child.optional && !child.optionalActive) continue
    if (node instanceof ParallelNode && node.mode === 'trigger-select' &&
      !node.triggerChildren.some(trigger => trigger.nodeId === child.id && trigger.mandatory)) continue
    const entry = firstRequiredEntry(child)
    if (entry) return entry
  }
}

export function inheritSpaceContinuation(host: EngineNode, body: EngineNode): void {
  const id = host.continuationHostId ?? (host instanceof ActionNode && host.actionSpaceUse ? host.id : undefined)
  if (!id) return
  const entry = firstRequiredEntry(body)
  if (entry) entry.continuationHostId = id
}

export function actionSpaceQueryContext(node: EngineNode, actionId?: string): Pick<ActionExecutionContext, 'actionSpaceUse'> {
  const effectiveId = actionId ?? (node instanceof ActionNode ? node.resolvedReplacement?.actionId ?? node.actionId : undefined)
  return { actionSpaceUse: node instanceof ActionNode && effectiveId === node.actionId ? node.actionSpaceUse : undefined }
}
