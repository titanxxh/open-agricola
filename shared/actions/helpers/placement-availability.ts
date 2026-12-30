import type { ActionExecutionContext, ActionChoiceOption, ActionSpace, GameState, PlayerState, Resource } from '../../contract/types'
import type { CardListenerDispatchInput } from '../../cards/card-listeners'
import { canSpaceAcceptWorker, filterActionSpacesByIds, findActionSpaceById, isSpaceBlocked } from '../../domain/space'
import { canMoorWorkerEnterSpace } from '../../moor/heating'
import { getMatchingListeners, executeCardListener, listenerOwnerOptions } from '../../cards/card-listeners'
import { resetComputeReplaceGuards } from '../../engine/replace-guard'
import { requireActionHookRegistry, type ActionHookResult } from '../hooks'
import { isPlacementActionDoableInFlowContext } from '../flow'
import { getActionDefinition } from '../action-definition-lookup'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from './placement-constants'
import { readActionSnapshotExtraData } from '../../cards/helpers/action-snapshot'
import { withoutLastRoundPlacement } from '../../cards/helpers/round-placement'
import { evaluateWithReservedResources } from '../../cards/helpers/reserved-resources'
import { readCurrentSpaceUse, type SpaceUseHistory } from '../../domain/action-space-use'
import { canDrinkOnSpace, ciderPlacementOption, withPrintedGoods } from '../../irrigation/cider-placement'

export type AllowedPlacement = {
  spaceId: string
  allowOccupied: boolean
  withCider?: true
  option?: ActionChoiceOption
}

export const personSpaceUseContext = (actionContext: Record<string, unknown> | undefined): Record<string, unknown> =>
  ({ ...actionContext, trueAction: true })

type PlacementContextOverrides = Partial<Omit<CardListenerDispatchInput, 'actionHooks'>> & Pick<CardListenerDispatchInput, 'actionHooks'> & {
  ignoreWorkerAvailability?: boolean
  isActionDoable?: (space: ActionSpace, baseDoable: () => boolean) => boolean
}

const createPlaceFarmerVirtualSpace = (): ActionSpace => ({
  id: 'place-farmer',
  nameKey: 'actions.place-farmer.name',
  descriptionKey: 'actions.place-farmer.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: () => ({ type: 'ok' }),
  resources: {} as Resource,
  takenBy: [],
})

export const canUseExclusiveSpace = (space: ActionSpace, player: PlayerState, state: GameState): boolean => {
  const exclusive = space.exclusiveUse
  if (!exclusive) return true
  if (state.round >= exclusive.untilRound) return true
  return exclusive.playerId === player.id
}

export const exclusiveOwnerOverride = (space: ActionSpace, player: PlayerState, state: GameState): boolean =>
  space.exclusiveUse?.playerId === player.id && state.round < space.exclusiveUse.untilRound

export const openRoundForSpace = (state: GameState, space: ActionSpace): number => {
  const roundIndex = state.roundActionOrder?.indexOf(space.id) ?? -1
  return roundIndex === -1 ? space.roundAvailable : roundIndex + 1
}

export const canEnterSpace = (space: ActionSpace, player: PlayerState, state: GameState): boolean => {
  const exclusiveOverride = exclusiveOwnerOverride(space, player, state)
  if (exclusiveOverride) return true
  if (state.round < openRoundForSpace(state, space)) return false
  return canUseExclusiveSpace(space, player, state)
}

const canExecutePlacementSpace = (
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
  contextOverrides: PlacementContextOverrides,
): boolean => {
  const actionContext = personSpaceUseContext(resetComputeReplaceGuards(contextOverrides.actionContext))
  if (contextOverrides.isActionDoable) {
    const baseDoable = () => space.canBeExecutedByPlayer.call(
      space,
      state,
      player,
      {
        actionHooks: contextOverrides.actionHooks,
        actionSpaceUse: contextOverrides.actionSpaceUse ?? { newPlacement: true },
        sourceCard: contextOverrides.sourceCard,
        actionContext,
      },
    )
    return contextOverrides.isActionDoable(space, baseDoable)
  }
  return isPlacementActionDoableInFlowContext({
    actionHooks: contextOverrides.actionHooks,
    actionSpaceUse: contextOverrides.actionSpaceUse,
    actionId: space.id,
    action: space,
    state,
    player,
    space,
    sourceCard: contextOverrides.sourceCard,
    actionContext,
    resolveAction: (actionId) => findActionSpaceById(state, actionId) ?? getActionDefinition(actionId),
  })
}

export type WorkerPlacementCheck = PlacementContextOverrides & {
  allowOccupied?: boolean
  reserve?: Partial<Resource>
}

export const canPlaceWorkerOnSpace = (
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
  check: WorkerPlacementCheck,
): boolean => {
  if (!canEnterSpace(space, player, state)) return false
  if (isSpaceBlocked(space)) return false
  if (!check.allowOccupied && !canSpaceAcceptWorker(space)) return false
  if (!check.ignoreWorkerAvailability && !canMoorWorkerEnterSpace(state, player, space.id)) return false
  if (!check.reserve) return canExecutePlacementSpace(state, player, space, check)
  return evaluateWithReservedResources(state, player, check.reserve, (nextState, nextPlayer) =>
    canExecutePlacementSpace(nextState, nextPlayer, space, check))
}

const placementGrants = (
  state: GameState,
  player: PlayerState,
  contextOverrides: PlacementContextOverrides,
  baseOptions: ActionChoiceOption[],
) => {
  const result = contextOverrides.result ?? {
    type: 'request' as const,
    request: { kind: 'choice' as const, options: baseOptions },
  }
  const actionResults = requireActionHookRegistry(contextOverrides.actionHooks).run({
    actionHooks: contextOverrides.actionHooks,
    state,
    player,
    space: createPlaceFarmerVirtualSpace(),
    actionId: 'place-farmer',
    phase: 'computeArgs',
    sourceCard: contextOverrides.sourceCard,
    params: contextOverrides.params,
    costs: contextOverrides.costs,
    actionContext: contextOverrides.actionContext,
    result,
  })
  const listenerContext: CardListenerDispatchInput = {
    ...contextOverrides,
    actionSpaceUse: undefined,
    actionHooks: contextOverrides.actionHooks,
    state,
    player,
    space: createPlaceFarmerVirtualSpace(),
    actionId: 'place-farmer',
    phase: 'computeArgs',
    result,
  }
  const matched = getMatchingListeners(listenerContext)
  const listenerResults = matched
    .map(entry =>
      executeCardListener(entry.registration, listenerContext, listenerOwnerOptions(entry)),
    )
    .filter((r): r is ActionHookResult => Boolean(r))

  return [...actionResults, ...listenerResults]
}

export const otherOccupiedSpaceGrants = (
  context: ActionExecutionContext & SpaceUseHistory,
  sourceCard: string,
): ActionHookResult[] => {
  const { state, player, space, actionHooks, actionSpaceUse, actionContext } = context
  if (readCurrentSpaceUse(context, space.id)?.use.ciderWith) return [{}]
  const workerId = actionSpaceUse?.personUse?.workerId ?? actionContext?.placedWorkerId
    ?? readActionSnapshotExtraData<string>(player, 'placedWorkerId')
  const prior = {
    ...space,
    takenBy: space.takenBy.filter(ref => ref.playerId !== player.id || ref.workerId !== workerId),
  }
  if (!prior.takenBy.length) return []
  const priorPlayer = typeof workerId === 'string' ? withoutLastRoundPlacement(player, space.id, workerId) : player
  const before = {
    ...state,
    players: state.players.map(p => p.id === player.id ? priorPlayer : p),
    actionSpaces: state.actionSpaces.map(s => s.id === space.id ? prior : s),
  }
  const target = OCCUPIED_SPACE_CHOICE_PREFIX + space.id
  const placementSource = actionContext?.placementSourceCard
  return placementGrants(before, priorPlayer, {
    actionHooks, actionContext,
    sourceCard: typeof placementSource === 'string' ? placementSource : undefined,
  }, []).filter(grant =>
    grant.sourceCard !== sourceCard && grant.extraOptions?.some(opt => opt.value === target && !opt.disabled),
  )
}

export function computeAllowedPlacementSpaces(
  state: GameState,
  player: PlayerState,
  contextOverrides: PlacementContextOverrides,
): AllowedPlacement[] {
  const base: AllowedPlacement[] = state.actionSpaces
    .filter((s) => canPlaceWorkerOnSpace(state, player, s, contextOverrides))
    .map(s => ({ spaceId: s.id, allowOccupied: false }))

  const baseOptions = filterActionSpacesByIds(state, base.map((entry) => entry.spaceId)).map((space) => ({
    value: space.id,
    labelKey: space.nameKey,
  }))
  const extra: AllowedPlacement[] = []
  for (const result of placementGrants(state, player, contextOverrides, baseOptions)) {
    for (const opt of result.extraOptions ?? []) {
      if (!opt.value.startsWith(OCCUPIED_SPACE_CHOICE_PREFIX)) continue
      const spaceId = opt.value.slice(OCCUPIED_SPACE_CHOICE_PREFIX.length)
      const space = findActionSpaceById(state, spaceId)
      if (!space || !canPlaceWorkerOnSpace(state, player, space, { ...contextOverrides, allowOccupied: true })) continue
      extra.push({ spaceId, allowOccupied: true, option: opt })
    }
  }

  const seen = new Set<string>()
  const merged: AllowedPlacement[] = []
  for (const entry of [...base, ...extra]) {
    if (seen.has(entry.spaceId)) continue
    seen.add(entry.spaceId)
    merged.push(entry)
  }
  return merged
}

export const findCiderPlacement = (
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
  contextOverrides: PlacementContextOverrides,
): AllowedPlacement | undefined => {
  if (!canDrinkOnSpace(state, player, space)) return undefined
  const stocked = withPrintedGoods(state, space)
  return canPlaceWorkerOnSpace(stocked.state, player, stocked.space, { ...contextOverrides, allowOccupied: true, reserve: { cider: 1 } })
    ? { spaceId: space.id, allowOccupied: true, withCider: true, option: ciderPlacementOption(space) }
    : undefined
}

export const computePersonPlacements = (
  state: GameState,
  player: PlayerState,
  contextOverrides: PlacementContextOverrides,
): AllowedPlacement[] => [
  ...computeAllowedPlacementSpaces(state, player, contextOverrides),
  ...state.actionSpaces.flatMap(space => findCiderPlacement(state, player, space, contextOverrides) ?? []),
]
