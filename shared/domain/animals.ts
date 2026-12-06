import type { GameState, PlayerState } from '../contract/types'
import type { AnimalKey } from '../contract/animals'
import { ALL_ANIMAL_KEYS } from '../contract/animals'
import {
  type AnimalCounts,
  createAnimalCounts,
  isAnimalKey,
  readAnimalHolderCounts,
  sumAnimalCounts,
  writeAnimalHolderCounts,
} from './animal-holder-state'
import { getPastureAnimalCounts, setPastureAnimalCounts } from './pasture'
export type { AnimalKey }

export const getRoomAnimals = (player: Pick<PlayerState, 'houseAnimals' | 'roomTiles'>): Record<string, AnimalKey> => {
  const rooms = new Set(player.roomTiles.map(tile => `${tile.row}-${tile.col}`))
  return Object.fromEntries(Object.entries(player.houseAnimals).filter(([room]) => rooms.has(room)))
}

export const countRoomAnimals = (player: Pick<PlayerState, 'houseAnimals' | 'roomTiles'>, type?: AnimalKey): number =>
  Object.values(getRoomAnimals(player)).filter(animal => type === undefined || animal === type).length

const ZERO: AnimalCounts = createAnimalCounts()

const addCounts = (
  target: AnimalCounts,
  counts: Partial<Record<AnimalKey, number>>,
) => {
  for (const key of ALL_ANIMAL_KEYS) {
    const amount = counts[key] ?? 0
    if (amount > 0) target[key] = (target[key] ?? 0) + amount
  }
}

const entryAnimalOwnerId = (entry: unknown): string | undefined =>
  entry && typeof entry === 'object' && typeof (entry as { animalOwnerPlayerId?: unknown }).animalOwnerPlayerId === 'string'
    ? (entry as { animalOwnerPlayerId: string }).animalOwnerPlayerId
    : undefined

const readAnimalHolderCountsWithZones = (
  extraData: unknown,
  animalOwnerPlayerId?: string,
): AnimalCounts => {
  const total = readAnimalHolderCounts(extraData)
  if (!extraData || typeof extraData !== 'object') return total
  const zoneCounts = (extraData as { animalCountsByZone?: unknown }).animalCountsByZone
  if (!zoneCounts || typeof zoneCounts !== 'object') return total
  for (const entry of Object.values(zoneCounts)) {
    const ownerId = entryAnimalOwnerId(entry)
    if (animalOwnerPlayerId && ownerId && ownerId !== animalOwnerPlayerId) continue
    addCounts(total, readAnimalHolderCounts(entry))
  }
  return total
}

const readHostedAnimalHolderCounts = (
  extraData: unknown,
  animalOwnerPlayerId: string,
): AnimalCounts => {
  const total = createAnimalCounts()
  if (!extraData || typeof extraData !== 'object') return total
  const zoneCounts = (extraData as { animalCountsByZone?: unknown }).animalCountsByZone
  if (!zoneCounts || typeof zoneCounts !== 'object') return total
  for (const entry of Object.values(zoneCounts)) {
    if (entryAnimalOwnerId(entry) !== animalOwnerPlayerId) continue
    addCounts(total, readAnimalHolderCounts(entry))
  }
  return total
}

const subtractFromCountsByZone = (
  extraData: Record<string, unknown>,
  type: AnimalKey,
  amount: number,
  animalOwnerPlayerId?: string,
  requireExplicitAnimalOwner = false,
) => {
  let remaining = amount
  const zoneCounts = extraData.animalCountsByZone
  if (!zoneCounts || typeof zoneCounts !== 'object') return remaining
  for (const entry of Object.values(zoneCounts)) {
    if (remaining <= 0) break
    if (!entry || typeof entry !== 'object') continue
    const ownerId = entryAnimalOwnerId(entry)
    if (animalOwnerPlayerId && ownerId !== animalOwnerPlayerId) {
      if (ownerId || requireExplicitAnimalOwner) continue
    }
    const zoneExtra = entry as Record<string, unknown>
    const counts = readAnimalHolderCounts(zoneExtra)
    const take = Math.min(counts[type] ?? 0, remaining)
    if (take <= 0) continue
    counts[type] -= take
    writeAnimalHolderCounts(zoneExtra, counts)
    remaining -= take
  }
  return remaining
}

export const getAssignedAnimalsByType = (player: PlayerState, state?: GameState): AnimalCounts => {
  const result: AnimalCounts = { ...ZERO }
  for (const pasture of player.pastures ?? []) addCounts(result, getPastureAnimalCounts(pasture))
  for (const animal of Object.values(getRoomAnimals(player))) result[animal] = (result[animal] ?? 0) + 1
  for (const assignment of Object.values(player.stableAnimals ?? {})) {
    if (isAnimalKey(assignment.animalType)) {
      result[assignment.animalType] = (result[assignment.animalType] ?? 0) + assignment.animalCount
    }
  }
  for (const cardState of Object.values(player.cardStates ?? {})) {
    addCounts(result, readAnimalHolderCountsWithZones(cardState?.extraData, player.id))
  }
  if (state) {
    for (const storagePlayer of state.players ?? []) {
      if (storagePlayer.id === player.id) continue
      for (const cardState of Object.values(storagePlayer.cardStates ?? {})) {
        addCounts(result, readHostedAnimalHolderCounts(cardState?.extraData, player.id))
      }
    }
  }
  return result
}

export const getAssignedAnimalCount = (player: PlayerState, state?: GameState): number => {
  const byType = getAssignedAnimalsByType(player, state)
  return sumAnimalCounts(byType)
}

export const subtractAnimalsFromBoard = (
  player: PlayerState,
  counts: Partial<Record<AnimalKey, number>>,
  state?: GameState,
): void => {
  for (const type of ALL_ANIMAL_KEYS) {
    let remaining = counts[type] ?? 0
    if (remaining <= 0) continue
    for (const pasture of player.pastures ?? []) {
      if (remaining <= 0) break
      const counts = getPastureAnimalCounts(pasture)
      const take = Math.min(counts[type] ?? 0, remaining)
      if (take <= 0) continue
      counts[type] = (counts[type] ?? 0) - take
      remaining -= take
      setPastureAnimalCounts(pasture, counts)
    }
    for (const [room, animal] of Object.entries(getRoomAnimals(player))) {
      if (remaining <= 0) break
      if (animal !== type) continue
      delete player.houseAnimals[room]
      remaining -= 1
    }
    if (remaining > 0 && player.stableAnimals) {
      for (const [key, assignment] of Object.entries(player.stableAnimals)) {
        if (remaining <= 0) break
        if (assignment.animalType !== type) continue
        const take = Math.min(assignment.animalCount, remaining)
        assignment.animalCount -= take
        remaining -= take
        if (assignment.animalCount === 0) delete player.stableAnimals[key]
      }
    }
    if (remaining > 0) {
      for (const state of Object.values(player.cardStates ?? {})) {
        if (remaining <= 0) break
        const extra = state?.extraData as Record<string, unknown> | undefined
        if (!extra) continue
        const counts = readAnimalHolderCounts(extra)
        const take = Math.min(counts[type] ?? 0, remaining)
        if (take > 0) {
          counts[type] -= take
          writeAnimalHolderCounts(extra, counts)
          remaining -= take
        }
        if (remaining > 0) {
          remaining = subtractFromCountsByZone(extra, type, remaining, state ? player.id : undefined)
        }
      }
    }
    if (remaining > 0 && state) {
      for (const storagePlayer of state.players ?? []) {
        if (remaining <= 0) break
        if (storagePlayer.id === player.id) continue
        for (const cardState of Object.values(storagePlayer.cardStates ?? {})) {
          if (remaining <= 0) break
          const extra = cardState?.extraData as Record<string, unknown> | undefined
          if (!extra) continue
          remaining = subtractFromCountsByZone(extra, type, remaining, player.id, true)
        }
      }
    }
    player.resources[type] = Math.max(0, (player.resources[type] ?? 0) - (counts[type] ?? 0))
  }
}
