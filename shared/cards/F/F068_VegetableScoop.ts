import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F068_VegetableScoop'

const listener: CardListenerRegistration = {
  id: 'F068-vegetable-scoop-before-vegetable-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['vegetable-seeds'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { vegetable: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F068_VegetableScoop = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Vegetable Scoop",
    deck: "F",
    number: 68,
    category: "CROP_PROVIDER",
    desc: ["Each time you use the __Vegetable Seeds__ action space, you get 1 additional <VEGETABLE>."],
    cost: { wood: 2 },
  },
  impl: cardImpl,
})

export const F068_VegetableScoop_impl = F068_VegetableScoop.impl
