import type { ActionChoiceOption, Resource } from '../../shared/contract/types'

export type BakeExchangeInfo = { food: number; max: number; paid: Partial<Resource> }

export const buildBakeExchangeInfo = (options: readonly ActionChoiceOption[]): Record<string, BakeExchangeInfo> =>
  Object.fromEntries(options.flatMap((option) => {
    const effect = option.effectPreview
    if (effect?.kind !== 'resourceExchange' || !option.quantityLimit) return []
    const paid = effect.resourcesPaid ?? {}
    const food = effect.resourcesGained?.food ?? 0
    return (paid.grain ?? 0) > 0 && food > 0 ? [[option.value, { food, max: option.quantityLimit, paid }]] : []
  }))

export const isGrainOnlyBake = (info: BakeExchangeInfo) =>
  Object.entries(info.paid).every(([resource, amount]) => (resource === 'grain' ? amount === 1 : !amount))

export const bakePaidTotals = (info: Record<string, BakeExchangeInfo>, counts: Record<string, number>) => {
  const totals: Partial<Record<keyof Resource, number>> = {}
  for (const [id, count] of Object.entries(counts)) {
    for (const [resource, amount] of Object.entries(info[id]?.paid ?? {}) as [keyof Resource, number][]) {
      totals[resource] = (totals[resource] ?? 0) + amount * count
    }
  }
  return totals
}

export const bakeCountLimit = (
  info: BakeExchangeInfo | undefined,
  current: number,
  resources: Partial<Resource>,
  totals: Partial<Record<keyof Resource, number>>,
) => {
  if (!info) return 0
  const more = Math.min(...(Object.entries(info.paid) as [keyof Resource, number][]).map(([resource, amount]) =>
    amount ? Math.floor(Math.max(0, (resources[resource] ?? 0) - (totals[resource] ?? 0)) / amount) : Infinity))
  return Math.min(info.max, current + more)
}

export const hasSelectedBakeGrain = (counts: Record<string, number>) =>
  Object.values(counts).some((count) => count > 0)

export const buildBakeBulkChoice = (counts: Record<string, number>) => {
  const entries = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => `${id}=${count}`)

  return entries.length > 0 ? `bulk:${entries.join(',')}` : null
}
