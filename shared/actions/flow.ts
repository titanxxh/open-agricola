import type {
  ActionChoiceOption,
  ActionDefinition,
  ActionExecutionContext,
  ActionFlow,
  ActionSpace,
  CanBeExecutedByPlayer,
  CanBeExecutedByPlayerContext,
  Resource,
} from '../contract/types'
import { requireActionHookRegistry, type ActionHookContext } from './hooks'
import { HookDispatcher } from '../engine/dispatcher'
import { getMatchingListeners, executeCardListener, listenerOwnerOptions } from '../cards/card-listeners'
import { getSuppressedBeforeListenerIds, suppressBeforeListeners } from '../engine/action-context-flags'
import { getSkipComputeReplaceListenerIds, withSkippedComputeReplaceListeners } from '../engine/replace-guard'
import { resolveCollection, transferCollection } from './effects/collect'
import { getPlayerActionSpaceConfig } from '../cards/player-action-space'
import { enteringSpace } from '../domain/space'

const deferredFlowDoableFns = new WeakSet<CanBeExecutedByPlayer>()
const flowDerivedDoableFns = new WeakMap<CanBeExecutedByPlayer, FlowActionResolver | undefined>()

const emptyResources: Resource = {
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
}

export type FlowActionResolver = (actionId: string) => ActionDefinition | undefined
export type FlowDoableContext = ActionExecutionContext
  & Partial<Pick<ActionHookContext, 'transactionEvents' | 'actionEvents' | 'eventQuery'>>

const canAccessActionSpace = (actionId: string, context: FlowDoableContext): boolean => {
  if (actionId !== context.space.id) return true
  const config = getPlayerActionSpaceConfig(actionId)
  if (config?.access !== 'owner') return true
  if (context.space.ownerId && context.space.ownerId !== context.player.id) return false
  return context.player.minorPlayed.includes(config.cardId) || context.player.occupationPlayed.includes(config.cardId)
}

const childCanBeExecutedContext = (context: FlowDoableContext): CanBeExecutedByPlayerContext => ({
  actionHooks: context.actionHooks,
  turnScopeProjection: context.turnScopeProjection,
  sourceCard: context.sourceCard,
  actionContext: context.actionContext,
  params: context.params,
  space: context.space,
  completedTransactionEvents: context.transactionEvents ?? context.completedTransactionEvents,
})

export const wrapOptional = (flow: ActionFlow): ActionFlow => ({
  type: 'seq',
  optional: true,
  children: [flow],
})

export const deriveCanBeExecutedByFlow = (): CanBeExecutedByPlayer => {
  const placeholder: CanBeExecutedByPlayer = () => {
    throw new Error('flow-derived canBeExecutedByPlayer has not been initialized')
  }
  deferredFlowDoableFns.add(placeholder)
  flowDerivedDoableFns.set(placeholder, undefined)
  return placeholder
}

export const isDeferredFlowDoable = (fn: CanBeExecutedByPlayer) =>
  deferredFlowDoableFns.has(fn)

export const isFlowDerivedDoable = (fn: CanBeExecutedByPlayer) =>
  flowDerivedDoableFns.has(fn)

const outsideEntry = (
  actionContext: FlowDoableContext['actionContext'],
): FlowDoableContext['actionContext'] => actionContext?.enteredSpaceId === undefined
  ? actionContext
  : { ...actionContext, enteredSpaceId: undefined }

const asActionSpace = (
  action: ActionDefinition,
  source: ActionDefinition | ActionSpace,
): ActionSpace => {
  if ('resources' in source && 'takenBy' in source) {
    return source
  }
  return {
    ...action,
    resources: { ...emptyResources },
    takenBy: [],
  }
}

export function choiceCandidates(
  hooks: HookDispatcher,
  executionContext: ActionExecutionContext,
  action: ActionDefinition,
  actionId: string,
): ActionChoiceOption[] {
  const baseOpts = action.getBaseChoiceOptions?.(executionContext) ?? []
  const candidateResults = hooks.computeChoiceCandidates({
    ...executionContext,
    actionId,
  })
  const extraOpts = candidateResults
    .flatMap((entry) => entry.extraOptions ?? [])
    .filter((opt): opt is ActionChoiceOption => Boolean(opt))
  const preset = executionContext.params?.selectedOption
  const seen = new Set<string>()
  const merged: ActionChoiceOption[] = []
  for (const opt of [...baseOpts, ...extraOpts]) {
    if (seen.has(opt.value)) continue
    if (typeof preset === 'string' && opt.value !== preset) continue
    seen.add(opt.value)
    merged.push(opt)
  }
  return merged
}

export function startableTargets(
  hooks: HookDispatcher,
  context: FlowDoableContext,
  action: ActionDefinition,
  resolveAction: FlowActionResolver,
  seenActionIds = new Set<string>(),
): ActionChoiceOption[] {
  if (action.costPreview?.isStructurallyPossible?.(context) === false) return []
  const actionId = action.id
  return choiceCandidates(hooks, context, action, actionId).filter(({ value }) => {
    const selected = {
      ...context, actionId,
      params: { ...context.params, selectedOption: value },
      actionContext: { ...context.actionContext, checkedReplaceAction: true },
    }
    if (isActionVetoedInFlowContext(selected)) return false
    return hooks.isOptionAffordable(selected, action) || canStartBefore(
      actionId, selected, resolveAction, seenActionIds,
      next => applyChildActionDoable(actionId, action, next, resolveAction, seenActionIds),
    )
  })
}

const applyChildActionDoable = (
  actionId: string,
  action: ActionDefinition,
  context: FlowDoableContext,
  resolveAction: FlowActionResolver,
  seenActionIds: Set<string>,
): boolean => {
  if (!canAccessActionSpace(actionId, context)) return false
  const actionKey = JSON.stringify([
    actionId,
    context.params ?? {},
    getSkipComputeReplaceListenerIds(context.actionContext).sort(),
  ])
  if (seenActionIds.has(actionKey)) {
    return false
  }

  const nextSeenActionIds = new Set(seenActionIds)
  nextSeenActionIds.add(actionKey)

  const strictDoable = action.strictCanExecute && action.flow && !isFlowDerivedDoable(action.canBeExecutedByPlayer)
    ? action.canBeExecutedByPlayer.call(context.space, context.state, context.player, childCanBeExecutedContext(context))
    : undefined
  if (strictDoable === false) return false
  const hooks = new HookDispatcher(requireActionHookRegistry(context.actionHooks))
  const replacement = hooks.applyComputeReplace({ ...context, actionId })
  const canStartAlternative = () => replacement.alternatives.some((alternative) => evaluateFlowDoable(alternative.flow, {
    ...context,
    sourceCard: alternative.sourceCard ?? context.sourceCard,
    actionContext: withSkippedComputeReplaceListeners(outsideEntry(context.actionContext), alternative.replacementListenerIds),
  }, resolveAction, nextSeenActionIds))
  if (replacement.actionId !== actionId) {
    const replaced = resolveAction(replacement.actionId)
    return (!!replaced && applyChildActionDoable(replacement.actionId, replaced, {
      ...context,
      actionSpaceUse: undefined,
      sourceCard: replacement.sourceCard ?? context.sourceCard,
      actionContext: { ...context.actionContext, checkedReplaceAction: true },
    }, resolveAction, nextSeenActionIds)) || canStartAlternative()
  }

  const originalCondition = action.originalActionCondition?.(context) ?? true
  if (action.chooseBeforeTriggers && context.params?.selectedOption === undefined) {
    return (originalCondition && startableTargets(hooks, context, action, resolveAction, nextSeenActionIds).length > 0)
      || (canStartAlternative() && !isActionVetoedInFlowContext({ ...context, actionId }))
  }
  const originalFlow = action.flow ?? (!originalCondition ? action.flowFactory?.(context) : undefined)
  let flowDoable: boolean | undefined
  const canStartOriginalFlow = () => {
    if (!originalFlow) return false
    return flowDoable ??= evaluateFlowDoable(originalFlow, {
      ...context,
      actionContext: {
        ...(actionId === context.space.id ? enteringSpace(context.actionContext, actionId) : context.actionContext),
        checkedReplaceAction: false,
      },
    }, flowDerivedDoableFns.get(action.canBeExecutedByPlayer) ?? resolveAction, nextSeenActionIds)
  }
  const initialDoable = () => {
    let doable = originalCondition && (strictDoable ?? (!isFlowDerivedDoable(action.canBeExecutedByPlayer) && action.canBeExecutedByPlayer.call(
      context.space,
      context.state,
      context.player,
      childCanBeExecutedContext(context),
    )))
    if (!doable) doable = canStartOriginalFlow()
    return doable
  }

  return hooks.applyIsDoable(
    { ...context, actionId },
    action,
    action.flow ? initialDoable() : initialDoable,
    () => canStartAlternative() || (originalCondition && canStartBefore(
      actionId, context, resolveAction, nextSeenActionIds,
      (next) => applyChildActionDoable(actionId, action, next, resolveAction, seenActionIds),
    )),
    () => originalCondition || canStartOriginalFlow(),
  )
}

const afterCollection = (
  context: FlowDoableContext,
  flow: ActionFlow,
): FlowDoableContext | undefined => {
  if (flow.type !== 'leaf' || flow.actionId !== 'collect' || flow.targetPlayerId !== context.player.id) return
  if (typeof flow.actionContext?.targetSpaceId !== 'string') return
  const take = resolveCollection({ state: context.state, actionContext: flow.actionContext })
  if (take.type === 'fail') return
  const { source, taken: gained } = take
  const space = { ...source, resources: { ...source.resources } }
  const player = { ...context.player, resources: { ...context.player.resources } }
  transferCollection(player, space, gained)
  return {
    ...context,
    player,
    space: source.id === context.space.id ? space : context.space,
    state: {
      ...context.state,
      players: context.state.players.map(entry => entry.id === player.id ? player : entry),
      actionSpaces: context.state.actionSpaces.map(entry => entry === source ? space : entry),
    },
  }
}

export const canStartBefore = (
  actionId: string,
  context: FlowDoableContext,
  resolveAction: FlowActionResolver,
  seenActionIds = new Set<string>(),
  retryHost?: (next: FlowDoableContext) => boolean,
): boolean => {
  if (context.actionContext?.skipBeforeTriggers === true) return false
  const suppressed = new Set(getSuppressedBeforeListenerIds(context.actionContext))
  return getMatchingListeners({ ...context, actionId, phase: 'before' }).some((entry) => {
    const { id, beforeAdmission } = entry.registration
    if (beforeAdmission === 'triggerOnly' || suppressed.has(id)) return false
    const result = executeCardListener(entry.registration, { ...context, actionId, phase: 'before' }, listenerOwnerOptions(entry))
    if (!result?.flow) return false
    const owner = context.state.players.find((candidate) => candidate.id === entry.ownerPlayerId) ?? context.player
    const actionContext = suppressBeforeListeners(context.actionContext, [id])
    const canStart = evaluateFlowDoable({ ...result.flow, optional: false }, {
      ...context, player: owner, sourceCard: result.sourceCard ?? entry.cardId, actionContext: outsideEntry(actionContext),
    }, resolveAction, seenActionIds)
    if (!canStart || beforeAdmission !== 'afterCollect') return canStart
    const next = afterCollection({ ...context, actionContext }, result.flow)
    return !!next && !!retryHost?.(next)
  })
}

export const evaluateFlowDoable = (
  flow: ActionFlow,
  context: FlowDoableContext,
  resolveAction: FlowActionResolver,
  seenActionIds = new Set<string>(),
): boolean => {
  context = {
    ...context,
    player: context.state.players.find((player) => player.id === flow.targetPlayerId) ?? context.player,
  }
  if (flow.optional) {
    return true
  }

  if (flow.type === 'leaf') {
    const action = resolveAction(flow.actionId)
    if (!action) {
      return false
    }
    const childContext: FlowDoableContext = {
      ...context,
      actionSpaceUse: flow.spaceUse,
      params: flow.params,
      sourceCard: flow.sourceCard ?? context.sourceCard,
      actionContext: flow.actionContext
        ? { ...(context.actionContext ?? {}), ...flow.actionContext }
        : context.actionContext,
    }
    const targetSpaceId = childContext.actionContext?.targetSpaceId
    if (typeof targetSpaceId === 'string') {
      childContext.space = context.state.actionSpaces.find((space) => space.id === targetSpaceId) ?? context.space
    }
    return applyChildActionDoable(
      flow.actionId,
      action,
      childContext,
      resolveAction,
      seenActionIds,
    )
  }

  if (flow.type === 'or' || flow.type === 'xor') {
    return flow.children.some((child) =>
      evaluateFlowDoable(child, context, resolveAction, seenActionIds),
    )
  }

  return flow.children.length === 0
    || evaluateFlowDoable(flow.children[0]!, context, resolveAction, seenActionIds)
}

export const isActionDoableInFlowContext = (
  args: FlowDoableContext & {
    actionId: string
    action: ActionDefinition
    resolveAction: FlowActionResolver
  },
): boolean => {
  const { actionId, action, resolveAction, ...context } = args
  return applyChildActionDoable(actionId, action, context, resolveAction, new Set())
}

export const isActionVetoedInFlowContext = (context: FlowDoableContext & { actionId: string }): boolean => {
  if (!canAccessActionSpace(context.actionId, context)) return true
  const actionHookDoable = requireActionHookRegistry(context.actionHooks).applyIsDoableDetailed(context, true)
  if (actionHookDoable.vetoed) return true
  const listenerContext = { ...context, actionHooks: context.actionHooks, phase: 'isDoable' as const, doable: actionHookDoable.doable }
  return getMatchingListeners(listenerContext).some((entry) =>
    executeCardListener(entry.registration, listenerContext, listenerOwnerOptions(entry))?.doable === false)
}

export const isPlacementActionDoableInFlowContext = (
  args: Parameters<typeof isActionDoableInFlowContext>[0] & { baseDoable?: () => boolean },
): boolean => {
  args = { ...args, actionSpaceUse: args.actionSpaceUse ?? { newPlacement: true } }
  const { action, resolveAction, baseDoable, ...context } = args
  if (isActionVetoedInFlowContext(context)) return false
  if (action.strictCanExecute && action.flow && !isFlowDerivedDoable(action.canBeExecutedByPlayer)
    && !(baseDoable?.() ?? action.canBeExecutedByPlayer.call(context.space, context.state, context.player,
      childCanBeExecutedContext(context)))) return false
  if (isActionDoableInFlowContext(args)) return true
  if (action.originalActionCondition?.(context) === false) return false
  return new HookDispatcher(requireActionHookRegistry(context.actionHooks)).applyIsDoable(context, action, false, () =>
    canStartBefore('place-farmer', { ...context, actionSpaceUse: undefined }, resolveAction))
}

export const initializeFlowDerivedCanBeExecutedByPlayer = (
  action: ActionDefinition,
  resolveAction: FlowActionResolver,
) => {
  if (!action.flow || !isDeferredFlowDoable(action.canBeExecutedByPlayer)) {
    return action
  }

  action.canBeExecutedByPlayer = function (
    this: ActionDefinition | ActionSpace,
    state,
    player,
    context,
  ) {
    const space = asActionSpace(action, this)
    return evaluateFlowDoable(
      action.flow!,
      {
        actionHooks: context?.actionHooks,
        turnScopeProjection: context?.turnScopeProjection,
        state,
        player,
        space,
        params: context?.params,
        sourceCard: context?.sourceCard,
        actionContext: 'takenBy' in this ? enteringSpace(context?.actionContext, space.id) : context?.actionContext,
      },
      resolveAction,
      new Set([`${action.id}:${JSON.stringify(context?.params ?? {})}`]),
    )
  }

  flowDerivedDoableFns.set(action.canBeExecutedByPlayer, resolveAction)
  return action
}
