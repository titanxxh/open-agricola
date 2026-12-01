import { isCardProvidedPaymentResourceKey } from '../../../contract/resource-keys'
import type {
  CardProvidedPaymentResourceConsume,
  CardProvidedPaymentResourceProvider,
  GameState,
  PaymentSolution,
  Resource,
  ResourceKey,
} from '../../../contract/types'
import { findPlayerById } from '../../../domain/player'
import { findActionSpaceById } from '../../../domain/space'

const backingStock = (state: GameState, source: CardProvidedPaymentResourceConsume): Partial<Resource> | undefined => {
  if (source.type === 'actionSpace') return findActionSpaceById(state, source.spaceId)?.resources
  return findPlayerById(state, source.playerId)?.cardStates?.[source.cardId]?.counters
}

// Two provider keys can spend the same resource pool. Group by the actual stock
// in this state so that enumeration and settlement check their combined demand.
const providerDebits = (
  state: GameState | undefined,
  solution: PaymentSolution,
  providers: readonly CardProvidedPaymentResourceProvider[] | undefined,
) => {
  const byKey = new Map((providers ?? []).map(provider => [provider.key, provider]))
  const debits = new Map<Partial<Resource>, Map<ResourceKey, number>>()
  for (const [key, amount] of Object.entries(solution.resourcesPaid)) {
    if (!key.includes(':') || amount === undefined || amount <= 0) continue
    if (!isCardProvidedPaymentResourceKey(key)) return
    const provider = byKey.get(key)
    if (!provider || !state || amount > Math.floor(provider.available)) return
    const stock = backingStock(state, provider.consume)
    if (!stock) return
    const resource = provider.consume.resource
    const demand = debits.get(stock) ?? new Map<ResourceKey, number>()
    const total = (demand.get(resource) ?? 0) + amount
    if (!(total <= (stock[resource] ?? 0))) return
    demand.set(resource, total)
    debits.set(stock, demand)
  }
  return debits
}

export const canConsumePaymentResourceProviders = (
  state: GameState | undefined,
  solution: PaymentSolution,
  providers: readonly CardProvidedPaymentResourceProvider[] | undefined,
): boolean => providerDebits(state, solution, providers) !== undefined

export const consumePaymentResourceProviders = (
  state: GameState | undefined,
  solution: PaymentSolution,
  providers: readonly CardProvidedPaymentResourceProvider[] | undefined,
): boolean => {
  const debits = providerDebits(state, solution, providers)
  if (!debits) return false
  for (const [stock, demand] of debits) {
    for (const [resource, amount] of demand) stock[resource] = stock[resource]! - amount
  }
  return true
}
