import type { GameState } from '../../contract/types.ts'
import { startPlayerOrder } from './round.ts'
import { appendImmediateEvents } from '../../events/append.ts'
import { fieldAndBreedSkipSources, isPlayerSkippingCurrentHarvest } from '../../cards/helpers/harvest-skip.ts'
import type { GameCore, SessionResponse } from '../session-core.ts'

export const getHarvestPlayerIndices = (state: GameState): number[] => {
  return getBeforeHarvestPlayerIndices(state)
    .filter((index) => !isPlayerSkippingCurrentHarvest(state, state.players[index]!))
}

export const getBeforeHarvestPlayerIndices = (state: GameState): number[] => startPlayerOrder(state)

export const getHarvestFieldPlayerIndices = (state: GameState): number[] =>
  getHarvestPlayerIndices(state).filter((index) => fieldAndBreedSkipSources(state, state.players[index]!).length === 0)

export const startHarvest = (core: GameCore): SessionResponse => {
  core.state.roundPhase = 'harvest'
  appendImmediateEvents(core.state, [{ type: 'harvest.started' }])
  return core.invokeHarvestFromBeforeHarvest()
}

export const startBreedPhase = (core: GameCore): SessionResponse => {
  core.state.completedFeedingPhases += 1
  return core.invokeAfterFeedingPhase()
}

export const continueAfterReorganizeHarvestBreed = (
  core: GameCore,
  playerIndex: number,
): void => {
  const nextPending = core.findNextHarvestReorgPlayerIndex(playerIndex)
  if (nextPending !== -1) {
    core.startReorgSubFlow(nextPending, 'harvest-breed')
    return
  }
  core.invokeEndHarvestEffects()
}
