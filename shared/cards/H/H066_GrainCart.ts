import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H066_GrainCart'

const listener: CardListenerRegistration = {
  id: 'H066-grain-cart-before-grain-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['grain-seeds'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { grain: 2 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H066_GrainCart = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Grain Cart",
    deck: "H",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each time you use the __Grain Seeds__ action space, you get 2 additional <GRAIN>."],
    cost: { wood: 2 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const H066_GrainCart_impl = H066_GrainCart.impl
