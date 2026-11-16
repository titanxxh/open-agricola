import { deriveCanBeExecutedByFlow } from '../../actions/flow'
import type { ActionDefinition } from '../../contract/types'

export const farmExpansion: ActionDefinition = {
  id: 'farm-expansion',
  farmBuild: { kinds: ['rooms', 'stables'] },
  nameKey: 'actions.farm-expansion.name',
  descriptionKey: 'actions.farm-expansion.description',
  roundAvailable: 1,
  gainPerRound: {},
  players: [1, 2, 3, 4, 5, 6],
  canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
  execute: () => ({ type: 'ok' }),
  flow: {
    type: 'or',
    promptKey: 'ui.interactionFarmExpansionSelect',
    children: [
      { type: 'leaf', actionId: 'construct' },
      { type: 'leaf', actionId: 'stables', actionContext: { specialStable: true } },
    ],
  },
}
