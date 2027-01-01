import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals'
import type { CardRuleContributions, FieldTileRules } from '../contract/card-state'
import { isFieldCrop, type FieldCrop } from '../contract/field-crops'
import type { PlayerState, ScoreCategoryKey, SupplyTokenKey } from '../contract/types'
import { getCardEffect } from './card-effects'

export const nonNegativeInteger = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0

export const collectCardRuleContributions = (player: PlayerState): CardRuleContributions[] => {
  const contributions: CardRuleContributions[] = []
  const sources = new Set([...(player.improvements ?? []), ...(player.minorPlayed ?? []), ...(player.occupationPlayed ?? [])])
  for (const cardId of sources) {
    const query = getCardEffect(cardId)?.getRuleContributions
    if (!query) continue
    const contribution = query(JSON.parse(JSON.stringify(player)) as PlayerState)
    if (contribution) contributions.push(structuredClone(contribution))
  }
  return contributions
}

export const getCardReservedSupplyCount = (player: PlayerState, key: SupplyTokenKey): number =>
  collectCardRuleContributions(player).reduce(
    (sum, contribution) => sum + nonNegativeInteger(contribution.reservedSupply?.[key]), 0,
  )

export const getCardUnusedSpaceReduction = (player: PlayerState, unusedSpaces: number): number =>
  Math.min(nonNegativeInteger(unusedSpaces), collectCardRuleContributions(player).reduce(
    (sum, contribution) => sum + nonNegativeInteger(contribution.unusedSpaceReduction), 0,
  ))

export const getCardFarmerScoreAdjustment = (player: PlayerState): number =>
  collectCardRuleContributions(player).reduce((sum, contribution) => {
    const adjustment = contribution.farmerScoreAdjustment
    return sum + (typeof adjustment === 'number' && Number.isFinite(adjustment) ? Math.trunc(adjustment) : 0)
  }, 0)

export const getCardNegativeScoreCategories = (player: PlayerState): ReadonlySet<ScoreCategoryKey> | undefined => {
  let kept: Set<ScoreCategoryKey> | undefined
  for (const { negativeScoreCategories } of collectCardRuleContributions(player)) {
    if (!Array.isArray(negativeScoreCategories)) continue
    const listed = new Set(negativeScoreCategories)
    kept = new Set(kept ? [...kept].filter((key) => listed.has(key)) : listed)
  }
  return kept
}

export const getWorkshopScoringMaterials = (player: PlayerState) => {
  const materials = { wood: 0, clay: 0, reed: 0 }
  for (const contribution of collectCardRuleContributions(player)) {
    const stored = contribution.workshopScoringMaterials
    if (!stored) continue
    materials.wood += nonNegativeInteger(stored.wood)
    materials.clay += nonNegativeInteger(stored.clay)
    materials.reed += nonNegativeInteger(stored.reed)
  }
  return materials
}

export const getScoringAnimalCounts = (
  player: PlayerState,
  animals: Partial<Record<AnimalKey, number>> = player.resources,
): Record<AnimalKey, number> => {
  const counts = { sheep: animals.sheep ?? 0, boar: animals.boar ?? 0, cattle: animals.cattle ?? 0, horse: animals.horse ?? 0 }
  for (const { scoringAnimals } of collectCardRuleContributions(player)) {
    if (!scoringAnimals) continue
    for (const key of ALL_ANIMAL_KEYS) counts[key] += nonNegativeInteger(scoringAnimals[key])
  }
  return counts
}

export const getHeldCropCount = (player: PlayerState, crop: 'grain' | 'vegetable'): number =>
  collectCardRuleContributions(player).reduce(
    (sum, contribution) => sum + nonNegativeInteger(contribution.heldCrops?.[crop]), 0,
  )

export const getCardHeldAnimals = (player: PlayerState): { cardId: string; animals: Partial<Record<AnimalKey, number>> }[] => {
  const held: { cardId: string; animals: Partial<Record<AnimalKey, number>> }[] = []
  const sources = new Set([...(player.improvements ?? []), ...(player.minorPlayed ?? []), ...(player.occupationPlayed ?? [])])
  for (const cardId of sources) {
    const query = getCardEffect(cardId)?.getRuleContributions
    if (!query) continue
    const animals = query(JSON.parse(JSON.stringify(player)) as PlayerState)?.heldAnimals
    if (!animals) continue
    const counts = Object.fromEntries(Object.entries(animals)
      .map(([animal, count]) => [animal, nonNegativeInteger(count)])
      .filter(([, count]) => (count as number) > 0)) as Partial<Record<AnimalKey, number>>
    if (Object.keys(counts).length > 0) held.push({ cardId, animals: counts })
  }
  return held
}

export const getCardFallbackFenceSupplies = (player: PlayerState): { cardId: string; counterKey: string; count: number }[] => {
  const supplies: { cardId: string; counterKey: string; count: number }[] = []
  const sources = new Set([...(player.improvements ?? []), ...(player.minorPlayed ?? []), ...(player.occupationPlayed ?? [])])
  for (const cardId of sources) {
    const query = getCardEffect(cardId)?.getRuleContributions
    if (!query) continue
    const supply = query(JSON.parse(JSON.stringify(player)) as PlayerState)?.fallbackFenceSupply
    if (!supply || typeof supply.counterKey !== 'string') continue
    const count = nonNegativeInteger(supply.count)
    if (count > 0) supplies.push({ cardId, counterKey: supply.counterKey, count })
  }
  return supplies.sort((left, right) => left.cardId.localeCompare(right.cardId))
}

export const getCardFutureRoundFoodBonuses = (player: PlayerState): { cardId: string; food: number }[] => {
  const bonuses: { cardId: string; food: number }[] = []
  const sources = new Set([...(player.improvements ?? []), ...(player.minorPlayed ?? []), ...(player.occupationPlayed ?? [])])
  for (const cardId of sources) {
    const query = getCardEffect(cardId)?.getRuleContributions
    if (!query) continue
    const food = nonNegativeInteger(query(JSON.parse(JSON.stringify(player)) as PlayerState)?.futureRoundFoodBonus)
    if (food > 0) bonuses.push({ cardId, food })
  }
  return bonuses.sort((left, right) => left.cardId.localeCompare(right.cardId))
}

export const withCropsSownLikeVegetable = (player: PlayerState, crops: readonly FieldCrop[]): FieldCrop[] =>
  crops.includes('vegetable')
    ? [...new Set([...crops, ...collectCardRuleContributions(player).flatMap(({ cropsSownLikeVegetable }) => (cropsSownLikeVegetable ?? []).filter(isFieldCrop))])]
    : [...crops]

export const getOrdinaryFieldCrops = (player: PlayerState): FieldCrop[] => {
  const crops = new Set<FieldCrop>(['grain', 'vegetable'])
  for (const contribution of collectCardRuleContributions(player)) {
    for (const crop of contribution.farmyardFieldCrops ?? []) if (isFieldCrop(crop)) crops.add(crop)
  }
  return withCropsSownLikeVegetable(player, [...crops])
}

export const getCardFieldTileRules = (player: PlayerState): FieldTileRules => {
  const rules = collectCardRuleContributions(player).map(({ fieldTileRules }) => fieldTileRules)
  return {
    dryTilesSowable: rules.some(rule => rule?.dryTilesSowable === true),
    wateredTilesStandAlone: rules.some(rule => rule?.wateredTilesStandAlone === true),
  }
}

export const getCardFullTreeWood = (player: PlayerState, printed: number): number =>
  collectCardRuleContributions(player).reduce((full, { fullTreeWood }) => {
    const level = nonNegativeInteger(fullTreeWood)
    return level > 0 ? Math.min(full, level) : full
  }, printed)

export const getCardHarvestFruitPerFullTree = (player: PlayerState, printed: number): number =>
  collectCardRuleContributions(player).reduce(
    (most, { harvestFruitPerFullTree }) => Math.max(most, nonNegativeInteger(harvestFruitPerFullTree)), printed,
  )
