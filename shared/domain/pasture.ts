import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals'
import type { Pasture as PastureState, PlayerState } from '../contract/types'
import {
  compactAnimalCounts,
  createAnimalCounts,
  isAnimalKey,
  singleAnimalType,
  sumAnimalCounts,
  type AnimalCounts,
} from './animal-holder-state'
import { positionKey } from './farmyard-geometry'

type PastureAnimals = Pick<PastureState, 'animalType' | 'animalCount' | 'animalCounts'>

/** Animals in a pasture by species; a pasture with one species stores no `animalCounts`. */
export const getPastureAnimalCounts = (pasture: PastureAnimals): AnimalCounts => {
  const counts = createAnimalCounts()
  const stored = pasture.animalCounts
  if (stored && typeof stored === 'object') {
    for (const key of ALL_ANIMAL_KEYS) {
      const amount = stored[key]
      if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) counts[key] = Math.floor(amount)
    }
    if (sumAnimalCounts(counts) > 0) return counts
  }
  if (isAnimalKey(pasture.animalType) && Number.isFinite(pasture.animalCount) && pasture.animalCount > 0) {
    counts[pasture.animalType] = Math.floor(pasture.animalCount)
  }
  return counts
}

/** Write an animal assignment in place; animal assignments are not farm layout. */
export const setPastureAnimalCounts = (
  pasture: PastureState,
  counts: Partial<Record<AnimalKey, number>>,
): void => {
  const next = withPastureAnimalCounts(pasture, counts)
  pasture.animalType = next.animalType
  pasture.animalCount = next.animalCount
  if (next.animalCounts) pasture.animalCounts = next.animalCounts
  else delete pasture.animalCounts
}

/** The canonical pasture assignment: `animalCounts` only while several species share it. */
export const withPastureAnimalCounts = <T extends PastureState>(
  pasture: T,
  counts: Partial<Record<AnimalKey, number>>,
): T => {
  const { animalCounts: _previous, ...rest } = pasture
  const compact = compactAnimalCounts(counts)
  const total = sumAnimalCounts(compact)
  const animalType = singleAnimalType(compact)
  return {
    ...rest,
    animalType,
    animalCount: total,
    ...(total > 0 && !animalType ? { animalCounts: compact } : {}),
  } as T
}

/** Read-only pasture facts derived from the current farm, never stored. */
export type Pasture = Readonly<PastureState> & {
  readonly size: number
  readonly stables: number
  readonly capacity: number
  readonly hasWell: boolean
}

export const getPastureSize = (pasture: Pick<PastureState, 'tiles'>): number =>
  pasture.tiles.length

export const getPastureStableCount = (
  player: Pick<PlayerState, 'stableTiles'>,
  pasture: Pick<PastureState, 'tiles'>,
): number => {
  const stableKeys = new Set(player.stableTiles.map(positionKey))
  return pasture.tiles.filter(tile => stableKeys.has(positionKey(tile))).length
}

/** Base capacity; animal-zone queries apply card capacity modifiers afterwards. */
export const getPastureCapacity = (
  player: Pick<PlayerState, 'stableTiles'>,
  pasture: Pick<PastureState, 'tiles'>,
): number => getPastureSize(pasture) * 2 * 2 ** getPastureStableCount(player, pasture)

export const getFencedStableCount = (
  player: Pick<PlayerState, 'pastures' | 'stableTiles'>,
): number => player.pastures.reduce((sum, pasture) => sum + getPastureStableCount(player, pasture), 0)

export const getPastureViews = (player: Pick<PlayerState, 'pastures' | 'stableTiles'>): Pasture[] =>
  player.pastures.map(pasture => ({
    ...pasture,
    tiles: pasture.tiles.map(tile => ({ ...tile })),
    size: getPastureSize(pasture),
    stables: getPastureStableCount(player, pasture),
    capacity: getPastureCapacity(player, pasture),
    hasWell: false,
  }))
