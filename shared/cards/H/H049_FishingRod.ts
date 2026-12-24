import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H049_FishingRod'

const listener: CardListenerRegistration = {
  id: 'H049-fishing-rod-before-fishing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fishing'],
  handler: ({ state }) => ({ flow: gainLeaf(CARD_ID, { food: state.round >= 8 ? 2 : 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H049_FishingRod = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fishing Rod",
    deck: "H",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you get 1 additional <FOOD>. From Round 8 on, you get 2 additional <FOOD> instead of 1."],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const H049_FishingRod_impl = H049_FishingRod.impl
