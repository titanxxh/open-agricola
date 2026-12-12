import { OrNode, ParallelNode, SequenceNode } from './nodes'
import type { EngineNode } from './types'
import type { EngineTree } from './tree'

export const continuationHostIdOf = (node: EngineNode): string => node.continuationHostId ?? node.id

export function continuationParentHostIdOf(tree: EngineTree, node: EngineNode): string | undefined {
  const host = node.continuationHostId ? tree.findNodeById(node.continuationHostId) : node
  const id = host?.continuationParentHostNodeId ?? node.continuationParentHostNodeId
  const parent = id ? tree.findNodeById(id) : undefined
  return parent ? continuationHostIdOf(parent) : id
}

function firstRequiredEntry(node: EngineNode): EngineNode | undefined {
  if (node.getState() === 'resolved') return
  if (!(node instanceof SequenceNode || node instanceof ParallelNode)) return node
  for (const child of node.children) {
    if (child.optional && !child.optionalActive) continue
    if (node instanceof ParallelNode && node.mode === 'trigger-select' &&
      !node.triggerChildren.some(trigger => trigger.nodeId === child.id && trigger.mandatory)) continue
    const entry = firstRequiredEntry(child)
    if (entry) return entry
  }
}

export function inheritContinuationHost(host: EngineNode, body: EngineNode): void {
  if (!host.mandatory && !host.continuationHostId) return
  if (host instanceof OrNode && host.children.some(child => child.getState() === 'resolved')) return
  const entry = firstRequiredEntry(body)
  if (entry) entry.continuationHostId = continuationHostIdOf(host)
}
