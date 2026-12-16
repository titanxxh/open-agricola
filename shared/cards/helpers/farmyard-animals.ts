import { ALL_ANIMAL_KEYS } from '../../contract/animals'
import type { GameState, PlayerState } from '../../contract/types'
import { computeAnimalZones, readAnimalCountsForZoneAssignment } from '../../domain/animal-zones'

export const farmyardAnimalCounts = (player: PlayerState, state?: GameState) => {
  const result = { sheep: 0, boar: 0, cattle: 0, horse: 0 }
  for (const zone of computeAnimalZones(player, state)) {
    if (zone.zoneType === 'card' && (zone.ownerPlayerId !== player.id || (!zone.farmPosition && !zone.farmyardBacked))) continue
    const counts = readAnimalCountsForZoneAssignment(zone)
    for (const key of ALL_ANIMAL_KEYS) result[key] += counts[key] ?? 0
  }
  return result
}
