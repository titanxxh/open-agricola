import type { GameEvent } from '../../contract/events'
import type { GameState } from '../../contract/types'

export const getWorkPhaseEvents = (state: GameState): readonly GameEvent[] => {
  for (let index = state.events.length - 1; index >= 0; index -= 1) {
    const event = state.events[index]!
    if (event.round !== state.round) return []
    if (event.type === 'work.started') return state.events.slice(index + 1)
  }
  return []
}
