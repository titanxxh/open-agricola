import { expect, onTestFinished } from 'vitest'
import type { GameState, PlayerState } from '../../../shared/contract/types'
import { setWorkersAtHome } from '../../../shared/domain/player'
import { createWorkSession } from './session-fixtures'
import { withManualReactionOrder } from './trigger-select'

export const mixedSession = (
  round: number,
  configure: (state: GameState, player: PlayerState, opponent: PlayerState) => void,
  playerCount = 2,
) => {
  const session = createWorkSession(withManualReactionOrder({
    seed: 1477,
    options: { playerCount },
    configure: (state) => {
      state.round = round
      for (const player of state.players) {
        player.resources.food = 10
        setWorkersAtHome(state, player, 2)
      }
      configure(state, state.players[0]!, state.players[1]!)
    },
  }))
  onTestFinished(() => session.dispose())
  return session
}

export const revealSpace = (state: GameState, space: string) => {
  const index = state.roundActionOrder.indexOf(space)
  expect(index).toBeGreaterThanOrEqual(0)
  state.roundActionOrder[index] = state.roundActionOrder[0]!
  state.roundActionOrder[0] = space
}
