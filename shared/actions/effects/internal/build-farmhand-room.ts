import type { ActionDefinition } from '../../../contract/types'
import { incRoomsBuilt } from '../../../session/stats'

export const buildFarmhandRoomAction: ActionDefinition = {
  id: 'build-farmhand-room',
  nameKey: 'actions.build-farmhand-room.name',
  descriptionKey: 'actions.build-farmhand-room.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  previewEffect: () => ({ kind: 'virtualRoom', amount: 1, animalCapacity: 0 }),
  execute: ({ player }) => {
    player.rooms += 1
    incRoomsBuilt(player, 1)
    return { type: 'ok' }
  },
}
