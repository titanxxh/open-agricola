import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W054_ArtisansLunch'

const listener: CardListenerRegistration = {
  id: 'W054-artisans-lunch-before-fruit-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fruit-seeds'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W054_ArtisansLunch = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Artisan's Lunch",
    deck: "W",
    number: 54,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Fruit Seeds__ action space, you also get 1 <FOOD>."],
    cost: { clay: 1 },
    vp: 1,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W054_ArtisansLunch_impl = W054_ArtisansLunch.impl
