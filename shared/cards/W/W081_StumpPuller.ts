import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCutFruitTrees } from '../helpers/fruit-tree-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W081_StumpPuller'

const listener: CardListenerRegistration = {
  id: 'W081-stump-puller-after-cut',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['receive'],
  handler: context => {
    const wood = getCutFruitTrees(context).length
    return wood > 0 ? { flow: gainLeaf(CARD_ID, { wood }), sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W081_StumpPuller = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Stump Puller",
    deck: "W",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you cut down a Fruit Tree, you get 1 additional <WOOD>."],
    cost: { food: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W081_StumpPuller_impl = W081_StumpPuller.impl
