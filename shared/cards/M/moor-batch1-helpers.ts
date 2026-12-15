import type { ActionFlow, PlayerState, Resource } from '../../contract/types'
import { getFarmyardSpaceStates } from '../../domain/farmyard-space-states'
import { countUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import { getStableCountForCards } from '../../domain/stables'
import { initCardState } from '../helpers/card-state'
import { getPlayerBakeRates } from '../helpers/exchange-registry'
import { collectCardsAs, getCardDefinitionById } from '../helpers/card-type'
import { getLogicalFields } from '../helpers/card-field'

const CRAFT_REWARDS = { wood: 3, clay: 3, reed: 2 } as const
type CraftResource = keyof typeof CRAFT_REWARDS

export const allImprovementCount = (player: PlayerState) =>
  player.improvements.length + player.minorPlayed.length

export const majorImprovementCount = (player: PlayerState) =>
  collectCardsAs(player, 'major').length

export const countTerrain = (player: PlayerState, kind: 'forest' | 'moor') =>
  (player.farmTerrain ?? []).filter((tile) => tile.kind === kind).length

export const unusedFarmyardSpaces = countUnusedFarmyardSpaces

export const hasFarmShape = (player: PlayerState) =>
  getLogicalFields(player).length > 0 || player.pastures.length > 0 || getStableCountForCards(player) > 0

export const hasStableOrPasture = (player: PlayerState) =>
  getStableCountForCards(player) > 0 || player.pastures.length > 0

export const hasGrowingCrop = (player: PlayerState, crop: 'grain' | 'vegetable') =>
  getLogicalFields(player).some(field => field.stacks.some(stack => stack.kind === crop && stack.remaining > 0)) ||
  getFarmyardSpaceStates(player).some(space =>
    space.kind === 'non-field-crop-space' && space.crop?.kind === crop && space.crop.remaining > 0,
  )

export const bestBakeFood = (player: PlayerState) =>
  Math.max(0, ...getPlayerBakeRates(player).map((rate) => rate.rate))

export const craftBuildingResource = (cardId: string): CraftResource | undefined => {
  const def = getCardDefinitionById(cardId)
  if (def?.joineryIdentity) return 'wood'
  if (def?.potteryIdentity) return 'clay'
  if (cardId === 'Major_Basket' || cardId === 'Major_Basket2') return 'reed'
}

export const playerCraftBuildingIds = (player: PlayerState) =>
  collectCardsAs(player, 'major').filter(id => craftBuildingResource(id) !== undefined)

const craftResources = (player: PlayerState) => new Set(
  collectCardsAs(player, 'major').map(craftBuildingResource).filter(resource => resource !== undefined),
)

export const craftResourceGain = (player: PlayerState): Partial<Resource> => {
  const gain: Partial<Resource> = {}
  for (const resource of craftResources(player)) gain[resource] = CRAFT_REWARDS[resource]
  return gain
}

export const hasCraftBuilding = (player: PlayerState) => craftResources(player).size > 0

export const craftBuildingCount = (player: PlayerState) => craftResources(player).size

export const initUsageCounters = (player: PlayerState, cardId: string, amount: number) => {
  const counters = initCardState(player, cardId)
  counters.usage = amount
}

export const usageCounters = (player: PlayerState, cardId: string) =>
  player.cardStates?.[cardId]?.counters?.usage ?? 0

export const setUsageCounterLeaf = (cardId: string, value: number): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: cardId,
  params: { kind: 'set-counter', key: 'usage', value },
})
