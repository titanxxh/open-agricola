import { ALL_ANIMAL_KEYS, type AnimalKey } from './animals'

type AnimalCounts = Partial<Record<AnimalKey, number>>

export type AnimalZoneCapacity = {
  capacity: number
  reservedCapacity?: AnimalCounts
}

const heldIn = (counts: AnimalCounts, animal: AnimalKey) => Math.max(0, counts[animal] ?? 0)

const reservedFor = (zone: AnimalZoneCapacity, animal: AnimalKey) => Math.max(0, zone.reservedCapacity?.[animal] ?? 0)

export const freeSharedCapacity = (zone: AnimalZoneCapacity, counts: AnimalCounts): number =>
  ALL_ANIMAL_KEYS.reduce((free, animal) => {
    const held = heldIn(counts, animal)
    return held > 0 ? free - Math.max(1, held - reservedFor(zone, animal)) : free
  }, zone.capacity)

export const reservedRoomFor = (zone: AnimalZoneCapacity, counts: AnimalCounts, animal: AnimalKey): number => {
  const held = heldIn(counts, animal)
  if (held > 0) return Math.max(0, reservedFor(zone, animal) + 1 - held)
  return freeSharedCapacity(zone, counts) > 0 ? reservedFor(zone, animal) : 0
}

export const zoneRoomFor = (zone: AnimalZoneCapacity, counts: AnimalCounts, animal: AnimalKey): number =>
  Math.max(0, freeSharedCapacity(zone, counts)) + reservedRoomFor(zone, counts, animal)

export const currentZoneCapacity = (zone: AnimalZoneCapacity, counts: AnimalCounts): number =>
  ALL_ANIMAL_KEYS.reduce((total, animal) => total + (heldIn(counts, animal) > 0 ? reservedFor(zone, animal) : 0), zone.capacity)

export const largestZoneCapacity = (zone: AnimalZoneCapacity): number =>
  ALL_ANIMAL_KEYS.reduce((total, animal) => total + reservedFor(zone, animal), zone.capacity)
