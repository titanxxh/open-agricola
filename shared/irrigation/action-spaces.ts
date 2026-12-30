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

const fruitSeeds: ActionDefinition = {
  id: 'fruit-seeds',
  nameKey: 'actions.fruit-seeds.name',
  descriptionKey: 'actions.fruit-seeds.description',
  roundAvailable: 1,
  gainPerRound: {},
  players: [1, 2, 3, 4, 5, 6],
  canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
  execute: () => ({ type: 'ok' }),
  flow: {
    type: 'xor',
    children: [
      { type: 'leaf', actionId: 'gain', params: { fruit: 1 } },
      { type: 'leaf', actionId: 'gain', params: { cider: 1 } },
    ],
  },
}

const fruitUtilization: ActionDefinition = {
  id: 'fruit-utilization',
  nameKey: 'actions.fruit-utilization.name',
  descriptionKey: 'actions.fruit-utilization.description',
  rulesKey: 'actions.fruit-utilization.rules',
  roundAvailable: 1,
  gainPerRound: {},
  players: [1, 2, 3, 4, 5, 6],
  canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
  execute: () => ({ type: 'ok' }),
  flow: {
    type: 'or',
    promptKey: 'ui.interactionFruitUtilizationChoice',
    children: [
      { type: 'leaf', actionId: 'plant-fruit-trees' },
      { type: 'leaf', actionId: 'press-fruit' },
    ],
  },
}

export const irrigationActionDefinitions: ActionDefinition[] = [irrigation, trenching, fruitSeeds, fruitUtilization]

irrigationActionDefinitions.forEach(action => initializeFlowDerivedCanBeExecutedByPlayer(action, getActionDefinition))

export const createIrrigationActionSpaces = (playerCount: number): ActionSpace[] =>
  irrigationActionDefinitions
    .filter(action => action.players?.includes(playerCount))
    .map(action => ({ ...action, resources: { ...emptyResources }, takenBy: [], blockedBy: [] }))
