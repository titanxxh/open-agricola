import type { ActionHookRegistry } from '../../actions/hooks'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import type { GameState, PlayerState, Resource } from '../../contract/types'
import { createSyntheticActionSpace } from '../../domain/space'
import { evaluateWithReservedResources } from './reserved-resources'

export type GrantedAction = {
  cardId: string
  actionId: string
  actionContext?: Record<string, unknown>
  params?: Record<string, unknown>
}

export const canStartGrantedAction = (
  { cardId, actionId, actionContext, params }: GrantedAction,
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
): boolean => {
  const action = getActionDefinition(actionId)
  return !!action && isActionDoableInFlowContext({
    state,
    player,
    space: createSyntheticActionSpace(cardId),
    action,
    actionId,
    actionHooks,
    resolveAction: getActionDefinition,
    sourceCard: cardId,
    ...(actionContext ? { actionContext } : {}),
    ...(params ? { params } : {}),
  })
}

export const canStartAfterFee = (
  { fee, ...action }: GrantedAction & { fee: Partial<Resource> },
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
): boolean => evaluateWithReservedResources(state, player, fee, (nextState, nextPlayer) =>
  canStartGrantedAction(action, nextState, nextPlayer, actionHooks))
