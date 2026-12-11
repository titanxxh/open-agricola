import type { GameState, OpenBirth, PlayerState } from '../contract/types'
import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals'

type AnimalCounts = Partial<Record<AnimalKey, number>>

const unsettledBirths = (state: GameState | undefined, player: PlayerState | undefined): OpenBirth[] => {
  if (!state || !player) return []
  const harvest = state.harvestBirths?.[player.id]
  const other = state.nonHarvestBirths?.[player.id]
  return [...(other ? [other] : []), ...(harvest && !harvest.settled ? [harvest] : [])]
}

const protectingBirths = (state: GameState | undefined, player: PlayerState | undefined): OpenBirth[] => {
  if (!state || !player) return []
  const harvest = state.roundPhase === 'breeding' ? state.harvestBirths?.[player.id] : undefined
  const other = state.nonHarvestBirths?.[player.id]
  return [...(other ? [other] : []), ...(harvest ? [harvest] : [])]
}

const newbornsOnFarm = (birth: OpenBirth, animal: AnimalKey): number =>
  Math.max(0, (birth.newborns[animal] ?? 0) - (birth.offFarm?.[animal] ?? 0))

const protectedOnFarm = (birth: OpenBirth, animal: AnimalKey): number =>
  (birth.newborns[animal] ?? 0) > 0 ? (birth.parents[animal] ?? 0) + newbornsOnFarm(birth, animal) : 0

export const hasUnsettledNonHarvestNewborns = (state: GameState | undefined, player: PlayerState | undefined) =>
  !!player && !!state?.nonHarvestBirths?.[player.id]

export const hasUnsettledNewborns = (state: GameState | undefined, player: PlayerState | undefined) =>
  unsettledBirths(state, player).length > 0

export type BreedingCookingFloor = AnimalCounts | 'all'

export const breedingCookingFloor = (
  state: GameState | undefined,
  player: PlayerState | undefined,
): BreedingCookingFloor | undefined => {
  const births = protectingBirths(state, player)
  if (births.some(birth => birth.cookingClosed)) return 'all'
  const floor: AnimalCounts = {}
  for (const birth of births) {
    for (const animal of ALL_ANIMAL_KEYS) {
      const kept = protectedOnFarm(birth, animal)
      if (kept > 0) floor[animal] = Math.max(floor[animal] ?? 0, kept)
    }
  }
  return Object.keys(floor).length > 0 ? floor : undefined
}

export const protectedAnimalCount = (state: GameState | undefined, player: PlayerState, animal: AnimalKey): number => {
  const floor = breedingCookingFloor(state, player)
  return typeof floor === 'object' ? floor[animal] ?? 0 : 0
}

export const animalsPaidFromFarm = (
  state: GameState | undefined,
  player: PlayerState,
  animal: AnimalKey,
  left: number,
): void => {
  for (const birth of unsettledBirths(state, player)) {
    const parents = birth.parents[animal] ?? 0
    const missing = protectedOnFarm(birth, animal) - left
    if (parents > 0 && missing > 0) birth.parents[animal] = Math.max(0, parents - missing)
  }
}

export const cookingFloorAfterPayment = (
  state: GameState | undefined,
  player: PlayerState,
  animal: AnimalKey,
  floor: number,
  left: number,
): number => {
  const unpayable = protectingBirths(state, player).map(birth =>
    birth.settled ? protectedOnFarm(birth, animal) : newbornsOnFarm(birth, animal))
  return Math.max(0, ...unpayable, Math.min(floor, left))
}

export const newbornsMovedOffFarm = (state: GameState | undefined, player: PlayerState, animals: AnimalCounts): void => {
  for (const animal of ALL_ANIMAL_KEYS) {
    let remaining = animals[animal] ?? 0
    for (const birth of unsettledBirths(state, player)) {
      const moved = Math.min(remaining, newbornsOnFarm(birth, animal))
      if (moved <= 0) continue
      birth.offFarm = { ...birth.offFarm, [animal]: (birth.offFarm?.[animal] ?? 0) + moved }
      remaining -= moved
    }
  }
}

export const settleHousedNewborns = (
  birth: OpenBirth,
  after: AnimalCounts,
  animals: readonly AnimalKey[],
): AnimalCounts => {
  const housed: AnimalCounts = {}
  for (const animal of animals) {
    const litter = birth.newborns[animal] ?? 0
    const offFarm = Math.min(litter, birth.offFarm?.[animal] ?? 0)
    const retained = offFarm + Math.min(litter - offFarm, Math.max(0, (after[animal] ?? 0) - (birth.parents[animal] ?? 0)))
    if (retained > 0) {
      housed[animal] = retained
      birth.parents[animal] = Math.min(birth.parents[animal] ?? 0, after[animal] ?? 0)
    } else delete birth.parents[animal]
  }
  birth.newborns = { ...housed }
  if (birth.offFarm) {
    birth.offFarm = Object.fromEntries(Object.entries(birth.offFarm)
      .map(([animal, count]) => [animal, Math.min(count ?? 0, housed[animal as AnimalKey] ?? 0)] as const)
      .filter(([, count]) => count > 0))
  }
  return housed
}
