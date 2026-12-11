import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals'
import type { GameState, OpenBirth, PlayerState } from '../contract/types'

type AnimalCounts = Partial<Record<AnimalKey, number>>
type LegacyPlacement = { minimums?: AnimalCounts; animalCounts?: AnimalCounts; newborns?: AnimalCounts }
type LegacyState = GameState & {
  harvestBreedPlacement?: Record<string, LegacyPlacement>
  nonHarvestBreedPlacement?: Record<string, LegacyPlacement>
}

const unsettled = (player: PlayerState, placement: LegacyPlacement, litter: AnimalCounts): OpenBirth => {
  const birth: OpenBirth = { parents: {}, newborns: {}, cookingClosed: true }
  for (const animal of ALL_ANIMAL_KEYS) {
    const minimum = placement.minimums?.[animal]
    const count = player.resources[animal] ?? 0
    const born = litter[animal] ?? 0
    if (minimum === undefined || count === 0 || born <= 0) continue
    birth.newborns[animal] = born
    birth.parents[animal] = Math.max(0, minimum + count - (placement.animalCounts?.[animal] ?? 0) - born)
  }
  return birth
}

export const migrateLegacyBirths = (state: GameState): GameState => {
  const { harvestBreedPlacement, nonHarvestBreedPlacement, ...next } = state as LegacyState
  if (!harvestBreedPlacement && !nonHarvestBreedPlacement) return state
  const migrated: GameState = next
  if (harvestBreedPlacement) {
    migrated.harvestBirths = {}
    for (const player of state.players) {
      const summary = state.harvestBreedSummary?.[player.id]
      if (!summary || summary.animalCount <= 0) continue
      const placement = harvestBreedPlacement[player.id]
      migrated.harvestBirths[player.id] = placement
        ? unsettled(player, placement, summary.resources)
        : { parents: {}, newborns: { ...summary.resources }, settled: true, cookingClosed: true }
    }
  }
  if (nonHarvestBreedPlacement) {
    migrated.nonHarvestBirths = {}
    for (const player of state.players) {
      const placement = nonHarvestBreedPlacement[player.id]
      if (placement) migrated.nonHarvestBirths[player.id] = unsettled(player, placement, placement.newborns ?? {})
    }
  }
  return migrated
}
