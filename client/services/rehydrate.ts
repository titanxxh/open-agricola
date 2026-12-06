import type { SerializedGameState, SerializedPlayerState } from '../../shared/session/serialization'
import type { GameState } from '../../shared/contract/types'

export type ClientGameState = Omit<GameState, 'players' | 'farmersOfTheMoor'> & {
  players: SerializedPlayerState[]
  farmersOfTheMoor?: SerializedGameState['farmersOfTheMoor']
}

export function rehydrateStateForClient(raw: SerializedGameState): ClientGameState {
  return raw as unknown as ClientGameState
}
