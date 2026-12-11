import type { BreedPlacement, GameState, NonHarvestBreedPlacement, PlayerState } from '../contract/types'
import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals'

type AnimalCounts = Partial<Record<AnimalKey, number>>

const syncBreedPlacement = (placement: BreedPlacement, player: PlayerState, newborns: AnimalCounts | undefined): void => {
  for (const animal of ALL_ANIMAL_KEYS) {
    const minimum = placement.minimums[animal]
    if (minimum === undefined) continue
    const count = player.resources[animal] ?? 0
    if (count === 0) delete placement.minimums[animal]
    else {
      placement.minimums[animal] = Math.max(newborns?.[animal] ?? 1, minimum + count - (placement.animalCounts[animal] ?? 0))
    }
    placement.animalCounts[animal] = count
  }
}

export const syncHarvestBreedPlacement = (state: GameState | undefined, player: PlayerState): BreedPlacement | undefined => {
  const placement = state?.harvestBreedPlacement?.[player.id]
  if (placement) syncBreedPlacement(placement, player, state?.harvestBreedSummary?.[player.id]?.resources)
  return placement
}

export const syncNonHarvestBreedPlacement = (
  state: GameState | undefined,
  player: PlayerState,
): NonHarvestBreedPlacement | undefined => {
  const placement = state?.nonHarvestBreedPlacement?.[player.id]
  if (placement) syncBreedPlacement(placement, player, placement.newborns)
  return placement
}

export const syncBreedPlacements = (state: GameState | undefined, player: PlayerState) => {
  syncHarvestBreedPlacement(state, player)
  syncNonHarvestBreedPlacement(state, player)
}

export const hasUnsettledNonHarvestNewborns = (state: GameState | undefined, player: PlayerState | undefined) =>
  !!player && !!state?.nonHarvestBreedPlacement?.[player.id]

export type BreedingCookingFloor = AnimalCounts | 'all'

export const breedingCookingFloor = (
  state: GameState | undefined,
  player: PlayerState | undefined,
): BreedingCookingFloor | undefined => {
  if (!state || !player) return undefined
  const floor: AnimalCounts = {}
  const protect = (parents: AnimalCounts, newborns: Partial<Record<string, number>>, placement?: BreedPlacement) => {
    for (const animal of ALL_ANIMAL_KEYS) {
      const born = newborns[animal] ?? 0
      const unsettled = placement ? placement.minimums[animal] ?? 0 : Infinity
      const kept = Math.min((parents[animal] ?? 0) + born, unsettled)
      if (born > 0 && kept > 0) floor[animal] = Math.max(floor[animal] ?? 0, kept)
    }
  }
  const nonHarvest = state.nonHarvestBreedPlacement?.[player.id]
  if (nonHarvest) {
    if (!nonHarvest.parentAnimals) return 'all'
    protect(nonHarvest.parentAnimals, nonHarvest.newborns, nonHarvest)
  }
  const harvest = state.roundPhase === 'breeding' ? state.harvestBreedSummary?.[player.id] : undefined
  if (harvest && harvest.animalCount > 0) {
    const parents = state.harvestBreedParents?.[player.id]
    if (!parents) return 'all'
    protect(parents, harvest.resources, state.harvestBreedPlacement?.[player.id])
  }
  return Object.keys(floor).length > 0 ? floor : undefined
}

export const keepBreedMinimums = (state: GameState | undefined, player: PlayerState, pay: () => void): void => {
  syncBreedPlacements(state, player)
  const floor = breedingCookingFloor(state, player)
  const placements = [state?.harvestBreedPlacement?.[player.id], state?.nonHarvestBreedPlacement?.[player.id]]
  const before = placements.map(placement => placement && { ...placement.minimums })
  pay()
  syncBreedPlacements(state, player)
  if (typeof floor !== 'object') return
  placements.forEach((placement, index) => {
    for (const animal of ALL_ANIMAL_KEYS) {
      const minimum = placement?.minimums[animal]
      const kept = Math.min(floor[animal] ?? 0, before[index]?.[animal] ?? 0)
      if (placement && minimum !== undefined && kept > minimum) placement.minimums[animal] = kept
    }
  })
}

export const settleHousedNewborns = (
  placement: BreedPlacement,
  newborns: AnimalCounts,
  after: AnimalCounts,
  animals: readonly AnimalKey[],
): AnimalCounts => {
  const housed: AnimalCounts = {}
  for (const animal of animals) {
    const litter = newborns[animal] ?? 0
    const minimum = placement.minimums[animal] ?? Infinity
    const nonNewbornMinimum = Math.max(0, minimum - litter)
    const retained = Math.min(litter, Math.max(0, (after[animal] ?? 0) - nonNewbornMinimum))
    if (retained === 0) {
      delete placement.minimums[animal]
    } else {
      housed[animal] = retained
      placement.minimums[animal] = nonNewbornMinimum + retained
    }
  }
  placement.animalCounts = { ...after }
  return housed
}
