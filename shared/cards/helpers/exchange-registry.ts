import type { CardExchange } from '../../contract/cards'
import type { PlayerState, Resource } from '../../contract/types'
import { getRegisteredMinorImprovement, getRegisteredOccupation } from '../registry-display'

export type BakeRate = {
  cardId: string
  paid: Partial<Resource>
  rate: number
  max: number
  labelKey: string
}

const majorBakeTable: Record<string, { rate: number; max: number; labelKey: string }> = {
  Major_Fireplace1: { rate: 2, max: Infinity, labelKey: 'ui.interactionBakeBreadFireplace' },
  Major_Fireplace2: { rate: 2, max: Infinity, labelKey: 'ui.interactionBakeBreadFireplace' },
  Major_Fireplace3: { rate: 2, max: Infinity, labelKey: 'ui.interactionBakeBreadFireplace' },
  Major_CookingHearth1: { rate: 3, max: Infinity, labelKey: 'ui.interactionBakeBreadCookingHearth' },
  Major_CookingHearth2: { rate: 3, max: Infinity, labelKey: 'ui.interactionBakeBreadCookingHearth' },
  Major_CookingHearth3: { rate: 3, max: Infinity, labelKey: 'ui.interactionBakeBreadCookingHearth' },
  Major_Moor_Cookhouse1: { rate: 3, max: Infinity, labelKey: 'improvements.Major_Moor_Cookhouse1.name' },
  Major_Moor_Cookhouse2: { rate: 3, max: Infinity, labelKey: 'improvements.Major_Moor_Cookhouse2.name' },
  Major_ClayOven: { rate: 5, max: 1, labelKey: 'ui.interactionBakeBreadClayOven' },
  Major_ClayOven2: { rate: 5, max: 1, labelKey: 'ui.interactionBakeBreadClayOven' },
  Major_StoneOven: { rate: 4, max: 2, labelKey: 'ui.interactionBakeBreadStoneOven' },
  Major_StoneOven2: { rate: 4, max: 2, labelKey: 'ui.interactionBakeBreadStoneOven' },
}

const cardBakeRates = (cardId: string, exchanges: readonly CardExchange[] | undefined): BakeRate[] =>
  (exchanges ?? []).flatMap((ex) => {
    if (!(ex.triggers ?? []).includes('bake-bread')) return []
    const food = ex.to.food ?? 0
    if ((ex.from.grain ?? 0) <= 0 || food <= 0) return []
    return [{ cardId, paid: ex.from, rate: food, max: ex.max ?? Infinity, labelKey: `cards.${cardId}.bakeBread` }]
  })

export const getPlayerBakeRates = (player: PlayerState): BakeRate[] => {
  const rates: BakeRate[] = []
  for (const cardId of player.improvements) {
    const entry = majorBakeTable[cardId]
    if (entry) {
      rates.push({ cardId, paid: { grain: 1 }, ...entry })
    }
  }
  for (const cardId of player.minorPlayed) {
    const card = getRegisteredMinorImprovement(cardId)
    if (card?.isBaking) rates.push(...cardBakeRates(cardId, card.exchanges))
  }
  for (const cardId of player.occupationPlayed) {
    const card = getRegisteredOccupation(cardId)
    if (card?.isBaking) rates.push(...cardBakeRates(cardId, card.exchanges))
  }
  return rates
}

export const affordableBakeCount = (player: PlayerState, rate: BakeRate): number =>
  Math.min(rate.max, ...Object.entries(rate.paid).map(([resource, amount]) =>
    amount ? Math.floor((player.resources[resource as keyof Resource] ?? 0) / amount) : Infinity))

export const hasAnyBakingImprovement = (player: PlayerState): boolean => {
  if (player.improvements.some((id) => id in majorBakeTable)) return true
  for (const cardId of player.minorPlayed) {
    const card = getRegisteredMinorImprovement(cardId)
    if (card?.isBaking) return true
  }
  return false
}
