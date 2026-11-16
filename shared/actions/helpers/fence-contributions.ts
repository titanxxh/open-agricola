import type { ActionCostAttribution, PlayerState } from '../../contract/types'
import { getCardFallbackFenceSupplies } from '../../cards/card-rule-contributions'

export type FenceCostDiscount = { sourceCard: string; fenceCount: number }
export type FenceSupplyReservation = { sourceCard: string; counterKey: string; selectedCount: number; targetFarmPolicy?: 'own' }
export type FenceSupplyUsage = { sourceCard: string; counterKey: string; usedCount: number }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export const readFenceCostDiscounts = (context?: Record<string, unknown>): FenceCostDiscount[] => {
  if (!Array.isArray(context?.fenceCostDiscounts)) return []
  return context.fenceCostDiscounts.filter((entry): entry is FenceCostDiscount =>
    isRecord(entry) && typeof entry.sourceCard === 'string' && isCount(entry.fenceCount))
}

export const readFenceSupplyReservations = (
  player: PlayerState,
  context?: Record<string, unknown>,
): FenceSupplyReservation[] => {
  if (!isRecord(context?.fenceSupplyReservations)) return []
  return Object.entries(context.fenceSupplyReservations).flatMap(([sourceCard, entry]) => {
    if (!isRecord(entry) || typeof entry.counterKey !== 'string' || !isCount(entry.selectedCount)) return []
    if (entry.targetFarmPolicy !== undefined && entry.targetFarmPolicy !== 'own') return []
    if (entry.targetFarmPolicy === 'own' && typeof context.targetFarmPlayerId === 'string'
      && context.targetFarmPlayerId !== player.id) return []
    const available = Math.max(0, player.cardStates[sourceCard]?.counters?.[entry.counterKey] ?? 0)
    return [{ sourceCard, counterKey: entry.counterKey, selectedCount: Math.min(entry.selectedCount, available),
      ...(entry.targetFarmPolicy === 'own' ? { targetFarmPolicy: 'own' as const } : {}) }]
  }).sort((left, right) => left.sourceCard.localeCompare(right.sourceCard))
}

export const selectedFenceSupplyCount = (player: PlayerState, context?: Record<string, unknown>): number =>
  readFenceSupplyReservations(player, context).reduce((sum, entry) => sum + entry.selectedCount, 0)

/** Card-held fences an own build may still take once the ordinary supply runs out, net of this build's reservations. */
export const readFenceSupplyFallbacks = (
  player: PlayerState,
  context?: Record<string, unknown>,
): { sourceCard: string; counterKey: string; availableCount: number }[] => {
  if (typeof context?.targetFarmPlayerId === 'string' && context.targetFarmPlayerId !== player.id) return []
  const reservations = readFenceSupplyReservations(player, context)
  return getCardFallbackFenceSupplies(player).flatMap(({ cardId, counterKey, count }) => {
    const reserved = reservations
      .filter((entry) => entry.sourceCard === cardId && entry.counterKey === counterKey)
      .reduce((sum, entry) => sum + entry.selectedCount, 0)
    const availableCount = Math.max(0, count - reserved)
    return availableCount > 0 ? [{ sourceCard: cardId, counterKey, availableCount }] : []
  })
}

export const fallbackFenceSupplyCount = (player: PlayerState, context?: Record<string, unknown>): number =>
  readFenceSupplyFallbacks(player, context).reduce((sum, entry) => sum + entry.availableCount, 0)

/** New ordinary fences the fallback supplies: reservations go first, then the ordinary supply. */
export const fallbackFenceUseCount = (
  player: PlayerState,
  context: Record<string, unknown> | undefined,
  ordinaryFenceCount: number,
  ordinaryReserve: number,
): number => Math.min(
  fallbackFenceSupplyCount(player, context),
  Math.max(0, ordinaryFenceCount - selectedFenceSupplyCount(player, context) - ordinaryReserve),
)

export const fenceCostDiscountCount = (context?: Record<string, unknown>): number =>
  readFenceCostDiscounts(context).reduce((sum, entry) => sum + entry.fenceCount, 0)

export const settleFenceContributions = (
  player: PlayerState,
  context: Record<string, unknown> | undefined,
  ordinaryFenceCount: number,
  woodPerFence: number,
  /** The own ordinary supply before this build; omitted for builds that may not take card-held fallbacks. */
  ordinaryReserve?: number,
): { supplyUsage: FenceSupplyUsage[]; costAttribution: ActionCostAttribution[] } => {
  let remaining = ordinaryFenceCount
  const costAttribution: ActionCostAttribution[] = []
  const supplyUsage = readFenceSupplyReservations(player, context).map(entry => {
    const usedCount = Math.min(remaining, entry.selectedCount)
    remaining -= usedCount
    if (usedCount > 0) costAttribution.push({ sourceCard: entry.sourceCard, costs: { wood: -usedCount * woodPerFence } })
    return { sourceCard: entry.sourceCard, counterKey: entry.counterKey, usedCount }
  })
  let fallbackNeeded = ordinaryReserve === undefined ? 0 : Math.max(0, remaining - ordinaryReserve)
  for (const fallback of ordinaryReserve === undefined ? [] : readFenceSupplyFallbacks(player, context)) {
    const usedCount = Math.min(fallbackNeeded, fallback.availableCount)
    if (usedCount <= 0) continue
    fallbackNeeded -= usedCount
    remaining -= usedCount
    costAttribution.push({ sourceCard: fallback.sourceCard, costs: { wood: -usedCount * woodPerFence } })
    supplyUsage.push({ sourceCard: fallback.sourceCard, counterKey: fallback.counterKey, usedCount })
  }
  for (const discount of readFenceCostDiscounts(context)) {
    const used = Math.min(remaining, discount.fenceCount)
    remaining -= used
    if (used > 0) costAttribution.push({ sourceCard: discount.sourceCard, costs: { wood: -used * woodPerFence } })
  }
  return { supplyUsage, costAttribution }
}
