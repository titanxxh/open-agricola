import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'G109_FarmWorker'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const sellMaterial = (): ActionFlow => ({
  type: 'xor',
  optional: true,
  children: BUILDING_RESOURCES.map(resource => ({
    type: 'leaf',
    actionId: 'exchange',
    sourceCard: CARD_ID,
    actionContext: { directTrade: { from: { [resource]: 1 }, to: { food: 3 }, sourceId: CARD_ID } },
  })),
})

const listener: CardListenerRegistration = {
  id: 'G109-farm-worker-after-plow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['plow'],
  handler: context => {
    const plowed = getActionFarmOperations(context)
      ?.reduce((count, operation) => count + (operation.kind === 'plow' ? operation.positions.length : 0), 0) ?? 0
    if (plowed === 0 || BUILDING_RESOURCES.every(resource => context.player.resources[resource] === 0)) return
    return {
      flow: plowed === 1 ? sellMaterial() : { type: 'seq', children: Array.from({ length: plowed }, sellMaterial) },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G109_FarmWorker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Farm Worker",
    deck: "G",
    number: 109,
    category: "FOOD_PROVIDER",
    desc: ["For each <FIELD> that you plow, you can use this card to turn exactly 1 Building Resource into 3 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G109_FarmWorker_impl = G109_FarmWorker.impl
