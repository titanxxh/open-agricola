import type { ActionContext, ActionFlow, InternalActionChild } from '../contract/types'
import { isActivateCardActionNode } from './activation-action'
import { findActionNode } from './engine-utils'
import { ActionNode, OrNode, XorNode } from './nodes'
import type { EngineNode, InteractionContextSnapshot } from './types'

function readCollectContext(context: ActionContext): ActionContext {
  const { spaceId, ...rest } = context
  return { ...rest, targetSpaceId: spaceId }
}

function readChild<T extends InternalActionChild>(child: T): T {
  if (child.actionId !== 'collect' || typeof child.actionContext?.spaceId !== 'string') return child
  return { ...child, actionContext: readCollectContext(child.actionContext) }
}

export function readRetainedFlow(flow: ActionFlow): ActionFlow {
  if (flow.type === 'leaf') return readChild(flow)
  return { ...flow, children: flow.children.map(readRetainedFlow) }
}

export function restoreCollectContexts(node: EngineNode): void {
  if (node instanceof ActionNode) {
    if (node.actionId === 'collect' && typeof node.actionContext?.spaceId === 'string') {
      node.actionContext = readCollectContext(node.actionContext)
    }
    if (isActivateCardActionNode(node) && node.params.actionId === 'collect') {
      const { event } = node.params
      const context = event.actionContext as ActionContext | undefined
      if (typeof context?.spaceId === 'string') {
        const actionContext = readCollectContext(context)
        const { spaceId: _legacy, ...rest } = event
        node.params = { ...node.params, event: { ...rest, targetSpaceId: actionContext.targetSpaceId, actionContext } }
      }
    }
    if (node.deferredHostResult?.type === 'flow') {
      node.deferredHostResult = { ...node.deferredHostResult, flow: readRetainedFlow(node.deferredHostResult.flow) }
    }
    node.deferredAfterHostCommitChildren = node.deferredAfterHostCommitChildren?.map(readChild)
    node.deferredAfterHostChildren = node.deferredAfterHostChildren?.map(readChild)
  }
  if ((node instanceof OrNode || node instanceof XorNode) && node.pendingActionId === 'collect'
    && typeof node.pendingContextSnapshot?.actionContext?.spaceId === 'string') {
    const actionContext = readCollectContext(node.pendingContextSnapshot.actionContext)
    node.pendingContextSnapshot = { ...node.pendingContextSnapshot, actionContext }
  }
  const pending = node.getPending()
  const snapshot = pending?.contextSnapshot as InteractionContextSnapshot | undefined
  if (pending && typeof snapshot?.actionContext?.spaceId === 'string'
    && (pending.pendingActionId ?? findActionNode(node)?.actionId) === 'collect') {
    node.setPending({ ...pending, contextSnapshot: { ...snapshot, actionContext: readCollectContext(snapshot.actionContext) } })
  }
}
