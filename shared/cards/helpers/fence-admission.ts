import { canStartFencing } from '../../actions/effects/fencing'
import { readFenceSupplyFallbacks } from '../../actions/helpers/fence-contributions'
import type { ActionHookRegistry } from '../../actions/hooks'
import type { GameState, PlayerState } from '../../contract/types'

export const canStartFencingWithCardSupply = (
  actionHooks: ActionHookRegistry | undefined,
  state: GameState,
  player: PlayerState,
  actionContext: Record<string, unknown>,
  sourceCard: string,
): boolean => {
  if (canStartFencing(actionHooks, state, player, actionContext, { sourceCard })) return true
  const fenceSupplyReservations: Record<string, { counterKey: string; selectedCount: number }> = {}
  for (const supply of readFenceSupplyFallbacks(player)) {
    for (let selectedCount = 1; selectedCount <= supply.availableCount; selectedCount++) {
      fenceSupplyReservations[supply.sourceCard] = { counterKey: supply.counterKey, selectedCount }
      if (canStartFencing(actionHooks, state, player, { ...actionContext, fenceSupplyReservations }, { sourceCard })) return true
    }
  }
  return false
}
