import { deriveCanBeExecutedByFlow, initializeFlowDerivedCanBeExecutedByPlayer } from '../actions/flow'
import { getActionDefinition } from '../actions/index'
import { emptyResources } from '../contract/state-constants'
import type { ActionDefinition, ActionSpace } from '../contract/types'

const irrigation: ActionDefinition = {
  id: 'irrigation',
  nameKey: 'actions.irrigation.name',
  descriptionKey: 'actions.irrigation.description',
  roundAvailable: 1,
  gainPerRound: {},
  players: [1, 2, 3, 4, 5, 6],
  canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
  execute: () => ({ type: 'ok' }),
  flow: {
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'build-canals', actionContext: { exactCost: { wood: 1, max: 3 } } },
      { type: 'leaf', actionId: 'gain', params: { clay: 1 } },
    ],
  },
}

const trenching: ActionDefinition = {
  id: 'trenching',
  nameKey: 'actions.trenching.name',
  descriptionKey: 'actions.trenching.description',
  roundAvailable: 1,
  gainPerRound: {},
  players: [5, 6],
  canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
  execute: () => ({ type: 'ok' }),
  flow: {
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'build-canals', optional: true, actionContext: { exactCost: { max: 1 } } },
      { type: 'leaf', actionId: 'gain', params: { food: 2 } },
    ],
  },
}

export const irrigationActionDefinitions: ActionDefinition[] = [irrigation, trenching]

irrigationActionDefinitions.forEach(action => initializeFlowDerivedCanBeExecutedByPlayer(action, getActionDefinition))

export const createIrrigationActionSpaces = (playerCount: number): ActionSpace[] =>
  irrigationActionDefinitions
    .filter(action => action.players?.includes(playerCount))
    .map(action => ({ ...action, resources: { ...emptyResources }, takenBy: [], blockedBy: [] }))
