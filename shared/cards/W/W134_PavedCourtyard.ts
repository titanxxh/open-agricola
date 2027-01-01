import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W134_PavedCourtyard'
const TREES_FOR_POINT = [1, 3, 5]

const listener: CardListenerRegistration = {
  id: 'W134-paved-courtyard-after-renovation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['renovate-house'],
  handler: ({ player: { fruitTrees = [] } }) => {
    const score = TREES_FOR_POINT.filter(needed => fruitTrees.length >= needed).length
    return score > 0 ? { flow: bonusVpLeaf(CARD_ID, score), sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W134_PavedCourtyard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Paved Courtyard",
    deck: "W",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["Each time you renovate, if you have 1/3/5 Fruit Trees in your Farmyard, you immediately get 1/2/3 <SCORE>."],
    cost: { clay: 2 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W134_PavedCourtyard_impl = W134_PavedCourtyard.impl
