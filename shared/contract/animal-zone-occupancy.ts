type AnimalZoneOccupancy = {
  occupancyGroup?: string
  cardId?: string
  ownerPlayerId?: string
  occupiedZoneLimit?: number
  groupAnimalLimit?: number
  animalCount?: number
}

type AnimalZoneGroup = { zones: number; animals: number; zoneLimit: number; animalLimit: number }

export const animalZoneOccupancyGroup = (zone: Pick<AnimalZoneOccupancy, 'occupancyGroup' | 'cardId' | 'ownerPlayerId'>): string | undefined =>
  zone.occupancyGroup ?? (zone.cardId ? JSON.stringify([zone.cardId, zone.ownerPlayerId]) : undefined)

export const summarizeAnimalZoneGroups = (zones: readonly AnimalZoneOccupancy[]): Map<string, AnimalZoneGroup> => {
  const groups = new Map<string, AnimalZoneGroup>()
  for (const zone of zones) {
    const key = animalZoneOccupancyGroup(zone)
    if (key === undefined) continue
    const group = groups.get(key) ?? { zones: 0, animals: 0, zoneLimit: Infinity, animalLimit: Infinity }
    const count = Math.max(0, zone.animalCount ?? 0)
    groups.set(key, {
      zones: group.zones + Number(count > 0),
      animals: group.animals + count,
      zoneLimit: Math.min(group.zoneLimit, zone.occupiedZoneLimit ?? Infinity),
      animalLimit: Math.min(group.animalLimit, zone.groupAnimalLimit ?? Infinity),
    })
  }
  return groups
}

export const areZoneOccupancyLimitsSatisfied = (
  zones: readonly AnimalZoneOccupancy[],
): boolean => [...summarizeAnimalZoneGroups(zones).values()].every(group =>
  group.zones <= group.zoneLimit && group.animals <= group.animalLimit)
