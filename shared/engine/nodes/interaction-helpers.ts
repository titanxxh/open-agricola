import type {
  ActionExecutionContext,
  ActionFlow,
  ActionChoiceOption,
} from '../../contract/types'
import type { ActionRegistry } from '../registry'
import type { ComputeReplaceResult, HookDispatcher } from '../dispatcher'
import type { EngineNode } from '../types'
import { ActionNode } from './action-node'
import { SequenceNode } from './sequence-node'
import { ParallelNode } from './parallel-node'
import { OrNode } from './or-node'
import { XorNode } from './xor-node'
import { withSkippedComputeReplaceListeners } from '../replace-guard'

export function getOptionsSourceCard(options: ActionChoiceOption[]): string | undefined {
  if (options.length === 0) return undefined
  const normalized = options.map((option) =>
    typeof option.sourceCard === 'string' && option.sourceCard.length > 0
      ? option.sourceCard
      : null,
  )
  if (normalized.some((sourceCard) => sourceCard === null)) return undefined
  const sourceCards = [...new Set(normalized)] as string[]
  return sourceCards.length === 1 ? sourceCards[0] : undefined
}

export function resolveChoiceSourceCard(
  sourceCard: string | undefined,
  options: ActionChoiceOption[],
): string | undefined {
  return sourceCard ?? getOptionsSourceCard(options)
}

export function attachChoiceLabel(
  node: EngineNode,
  choiceLabelKey?: string,
  choiceLabelParams?: Record<string, unknown>,
): EngineNode {
  if (!choiceLabelKey) return node
  const labeledNode = node as EngineNode & {
    choiceLabelKey?: string
    choiceLabelParams?: Record<string, unknown>
  }
  labeledNode.choiceLabelKey = choiceLabelKey
  labeledNode.choiceLabelParams = choiceLabelParams
  return node
}

export function getChoiceLabel(
  node: EngineNode,
  registry: ActionRegistry,
): { labelKey: string; labelParams?: Record<string, unknown> } | null {
  const labeledNode = node as EngineNode & {
    choiceLabelKey?: string
    choiceLabelParams?: Record<string, unknown>
  }
  if (labeledNode.choiceLabelKey) {
    return {
      labelKey: labeledNode.choiceLabelKey,
      labelParams: labeledNode.choiceLabelParams,
    }
  }
  if (node instanceof ActionNode) {
    const action = registry.get(node.actionId)
    if (!action) return null
    return {
      labelKey: node.choiceLabelKey ?? action.nameKey,
      labelParams: node.choiceLabelParams,
    }
  }
  if ('children' in node) {
    const composite = node as { children: EngineNode[] }
    for (const child of composite.children) {
      const label = getChoiceLabel(child, registry)
      if (label) return label
    }
  }
  return null
}

export function getNodeSourceCard(node: EngineNode): string | undefined {
  const sourceCards = new Set<string>()
  const skipCompleted = node.getState() !== 'resolved'
  const visit = (entry: EngineNode) => {
    if (skipCompleted && entry.getState() === 'resolved') return
    if (entry instanceof ActionNode) {
      if (entry.sourceCard) sourceCards.add(entry.sourceCard)
      return
    }
    if (
      entry instanceof SequenceNode ||
      entry instanceof ParallelNode ||
      entry instanceof OrNode ||
      entry instanceof XorNode
    ) {
      entry.children.forEach(visit)
    }
  }
  visit(node)
  return sourceCards.size === 1 ? [...sourceCards][0] : undefined
}

export function getFlowSourceCard(flow: ActionFlow): string | undefined {
  if (flow.type === 'leaf') return flow.sourceCard
  const sourceCards = [...new Set(
    flow.children
      .map((child) => getFlowSourceCard(child))
      .filter((sourceCard): sourceCard is string => typeof sourceCard === 'string' && sourceCard.length > 0),
  )]
  return sourceCards.length === 1 ? sourceCards[0] : undefined
}

function markCheckedReplaceAction(
  actionContext?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...(actionContext ?? {}),
    checkedReplaceAction: true,
  }
}

function markFlowSkippedComputeReplaceListeners(
  flow: ActionFlow,
  listenerIds: readonly string[],
): ActionFlow {
  if (flow.type === 'leaf') {
    return {
      ...flow,
      actionContext: withSkippedComputeReplaceListeners(flow.actionContext, listenerIds),
    }
  }
  return {
    ...flow,
    children: flow.children.map((child) =>
      markFlowSkippedComputeReplaceListeners(child, listenerIds)),
  }
}

export function buildReplaceChoiceFlow(
  actionNode: Pick<
    ActionNode,
    'actionId' | 'params' | 'sourceCard' | 'actionContext' | 'choiceLabelKey' | 'choiceLabelParams' | 'optional' | 'optionalPromptKey' | 'expandFlow'
  >,
  alternatives: ComputeReplaceResult['alternatives'],
  replacedActionId: string,
): ActionFlow {
  const guardedAlternatives = alternatives.map((alternative) => {
    return markFlowSkippedComputeReplaceListeners(
      alternative.flow,
      alternative.replacementListenerIds,
    )
  })
  return {
    type: 'xor',
    children: [
      ...guardedAlternatives,
      {
        type: 'leaf',
        actionId: replacedActionId,
        expandFlow: actionNode.expandFlow,
        optional: actionNode.optional,
        promptKey: actionNode.optionalPromptKey,
        params: actionNode.params,
        sourceCard: actionNode.sourceCard,
        actionContext: markCheckedReplaceAction(actionNode.actionContext),
        choiceLabelKey: actionNode.choiceLabelKey,
        choiceLabelParams: actionNode.choiceLabelParams,
      },
    ],
  }
}

export function getReplaceAwareChoiceLabel(
  actionNode: ActionNode,
  executionContext: ActionExecutionContext,
  defaultLabel: { labelKey: string; labelParams?: Record<string, unknown> },
  actionNameKey: string,
  hooks: HookDispatcher,
  applyDefaultSourceCardToFlow: (flow: ActionFlow, sourceCard?: string) => ActionFlow,
): { labelKey: string; labelParams?: Record<string, unknown>; sourceCard?: string } {
  const replaceResult = hooks.applyComputeReplace({
    ...executionContext,
    actionId: actionNode.actionId,
  })
  const replaceSourceCard = replaceResult.sourceCard ?? actionNode.sourceCard
  if (actionNode.choiceLabelKey || defaultLabel.labelKey !== actionNameKey) {
    return { ...defaultLabel, sourceCard: replaceSourceCard }
  }
  if (replaceResult.alternatives.length === 0) {
    return { ...defaultLabel, sourceCard: replaceSourceCard }
  }
  const alternativeFlows = replaceResult.alternatives.map((alternative) =>
    applyDefaultSourceCardToFlow(alternative.flow, alternative.sourceCard))
  return {
    labelKey: 'ui.interactionActionOrReplace',
    labelParams: { actionNameKey: defaultLabel.labelKey },
    sourceCard: getFlowSourceCard({ type: 'xor', children: alternativeFlows }),
  }
}

