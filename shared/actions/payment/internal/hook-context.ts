import type { ActionHookRegistry } from '../../hooks'

import type { ActionSpace, GameState, PlayerState, Resource } from '../../../contract/types'
import type { CardListenerDispatchInput } from '../../../cards/card-listeners'

export const buildCardCostListenerContext = (
  state: GameState,
  player: PlayerState,
  actionId: string,
  actionHooks?: ActionHookRegistry,
): CardListenerDispatchInput => {
  const emptySpace: ActionSpace = {
    id: '',
    nameKey: '',
    descriptionKey: '',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => true,
    execute: () => ({ type: 'ok' as const }),
    resources: {} as Resource,
    takenBy: [],
  }

  return {
    actionHooks,
    state,
    player,
    space: emptySpace,
    actionId,
    phase: 'computeCosts',
  }
}
