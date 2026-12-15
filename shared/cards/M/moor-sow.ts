import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { sowAction } from '../../actions/effects/sow'
import type { ActionHookResult } from '../../actions/hooks'
import { createSyntheticActionSpace } from '../../domain/space'
import type { CardListenerContext } from '../card-listeners'

export const offerSowAction = (
  { state, player, actionHooks }: CardListenerContext,
  sourceCard: string,
): ActionHookResult | void => {
  if (!isActionDoableInFlowContext({
    state, player, actionHooks, sourceCard,
    actionId: 'sow',
    action: sowAction,
    space: createSyntheticActionSpace(sourceCard),
    resolveAction: getActionDefinition,
  })) return
  return {
    flow: { type: 'leaf', actionId: 'sow', optional: true, sourceCard },
    sourceCard,
  }
}
