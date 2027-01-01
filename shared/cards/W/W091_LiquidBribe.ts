import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W091_LiquidBribe'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const listener: CardListenerRegistration = {
  id: 'W091-liquid-bribe-after-collect',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['collect'],
  handler: context => {
    const taken = getAccumulationCollection(context)?.resources
    const [type, ...others] = BUILDING_RESOURCES.filter(resource => (taken?.[resource] ?? 0) > 0)
    if (!type || others.length > 0) return
    return payGainNode({ cardId: CARD_ID, cost: { cider: 1 }, gain: { [type]: 2 } })
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W091_LiquidBribe = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Liquid Bribe",
    deck: "W",
    number: 91,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you take Building Resources of one type from an accumulation space, you can pay 1 <CIDER> to get 2 additional Building Resources of that type from the general supply."],
    cost: { food: 1 },
    prerequisite: "1 Major Improvement",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W091_LiquidBribe_impl = W091_LiquidBribe.impl
