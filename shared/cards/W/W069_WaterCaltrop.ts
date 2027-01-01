import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W069_WaterCaltrop'

const listener: CardListenerRegistration = {
  id: 'W069-water-caltrop-after-collect',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['collect'],
  handler: context => {
    const collection = getAccumulationCollection(context)
    if (collection?.space.id !== 'fishing' || (collection.resources.food ?? 0) < 3) return
    return { flow: gainLeaf(CARD_ID, { fruit: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W069_WaterCaltrop = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Water Caltrop",
    deck: "W",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["Each time you take at least 3 <FOOD> from the __Fishing__ accumulation space, you also get 1 <FRUIT>."],
    cost: { food: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W069_WaterCaltrop_impl = W069_WaterCaltrop.impl
