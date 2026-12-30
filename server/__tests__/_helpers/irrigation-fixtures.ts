import { expect } from 'vitest'
import type { GameSession, SessionResponse } from '../../game/authoritative-session'
import type { GameState, PlayerState } from '../../../shared/contract/types'
import type { InitialStateOptions } from '../../../shared/session/state-bootstrap'
import { markAllWorkersUsed } from '../../../shared/domain/player'
import { createWorkSession } from './session-fixtures'

export const moorOptions: InitialStateOptions = {
  enableFarmersOfTheMoor: true,
  allowIncompleteFarmersOfTheMoorMinorDeal: true,
}

export const irrigationVariants = [
  ['Irrigation alone', {}],
  ['Irrigation with Farmers of the Moor', moorOptions],
] satisfies [string, InitialStateOptions][]

export const createIrrigationGame = (
  configure: (state: GameState, player: PlayerState) => void,
  options: InitialStateOptions = {},
): GameSession => createWorkSession({
  options: { enableIrrigation: true, ...options },
  configure: state => {
    for (const player of state.players) {
      player.resources.food = 20
      if (state.enableFarmersOfTheMoor) player.resources.fuel = 20
      if (player.farmTerrain) player.farmTerrain = []
    }
    configure(state, state.players[0]!)
  },
})

export const enterHarvestRound = (state: GameState, round = 4) => {
  state.round = round
  state.players.forEach(player => markAllWorkersUsed(state, player))
}

export const answerHarvest = (session: GameSession, started = session.performRoundEnd()): SessionResponse => {
  let response = started
  for (let step = 0; step < 20; step += 1) {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') return response
    const { request, playerIndex } = response.interaction
    if (request.kind === 'animal-reorg') return response
    if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
    else if (request.kind === 'heating') response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
    else if (request.kind === 'choice') response = session.resolveChoice(playerIndex, '__skip__')
    else throw new Error(`Unexpected harvest interaction: ${request.kind}`)
  }
  throw new Error('The harvest did not finish')
}
