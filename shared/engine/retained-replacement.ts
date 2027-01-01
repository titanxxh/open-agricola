import type { ActionExecutionContext } from '../contract/types'
import { continuationHostIdOf } from './continuation-host'
import type { Engine } from './engine'
import { ActionNode, SequenceNode, XorNode } from './nodes'
import { getSkipComputeReplaceListenerIds } from './replace-guard'

export function restoreFlagFirstReplacement(engine: Engine, hostId: string, context: ActionExecutionContext): boolean {
  const menu = engine.peekPendingHost()
  if (!(menu instanceof XorNode) || !menu.replacementOriginalNodeId || menu.selectedChildId ||
    continuationHostIdOf(menu) !== hostId) return false
  const request = menu.getPending()?.request
  if (request?.kind !== 'choice' || request.options.length !== 1) return false
  const choice = request.options[0]!
  if (choice.value === menu.replacementOriginalNodeId || choice.disabled || menu.children.length !== 2) return false
  const branch = menu.children.find(child => child.id === choice.value)
  const flag = branch instanceof SequenceNode && branch.children[0]
  if (!(flag instanceof ActionNode) || flag.actionId !== 'special-effect' || flag.params?.kind !== 'set-flag' ||
    flag.params.flag !== true || flag.getState() !== 'ready') return false
  const producer = getSkipComputeReplaceListenerIds(flag.actionContext).at(-1)
  if (!producer || !flag.sourceCard || flag.sourceCard !== menu.replacementSourceCards?.[choice.value]) return false

  const { tree, hooks } = engine._internals()
  const parent = tree.findParent(menu.id)
  if (!(parent instanceof SequenceNode)) return false
  const index = parent.children.indexOf(menu)
  const host = parent.children[index - 1]
  if (!(host instanceof ActionNode) || !host.mandatory || host.bodyStarted || host.getState() !== 'resolved' ||
    continuationHostIdOf(host) !== hostId || engine.outcomeOfContinue(context, host) !== 'completes') return false

  const replacement = hooks.applyComputeReplace({
    ...context, actionId: host.actionId, params: host.params, sourceCard: host.sourceCard, actionContext: host.actionContext,
  })
  const candidate = replacement.alternatives.find(option =>
    option.sourceCard === flag.sourceCard && option.replacementListenerIds.at(-1) === producer)
  const first = candidate?.flow.type === 'seq' && candidate.flow.children[0]
  if (!candidate || !first || first.type !== 'leaf' || first.actionId !== host.actionId ||
    replacement.actionId !== host.actionId || !engine.offerBeforeAnytimeWindow(host.id, true)) return false

  parent.children.splice(index, 1)
  host.setState('ready')
  host.resolvedReplacement = {
    actionId: host.actionId, sourceCard: replacement.sourceCard, deferredAlternatives: [candidate],
  }
  return true
}
