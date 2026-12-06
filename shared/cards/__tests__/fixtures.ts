import type { ActionSpace } from '../../contract/types'

export function mkActionSpace(partial: { id: string } & Partial<ActionSpace>): ActionSpace {
  return {
    id: partial.id,
    nameKey: partial.id,
    descriptionKey: partial.id,
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => true,
    execute: () => ({ type: 'ok' }),
    resources: {},
    takenBy: [],
    ...partial,
  }
}
