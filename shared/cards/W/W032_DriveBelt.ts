import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isMillSpace } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W032_DriveBelt'

const listener: CardListenerRegistration = {
  id: 'W032-drive-belt-before-mill-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ space }) => isMillSpace(space) ? { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID } : undefined,
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W032_DriveBelt = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Drive Belt",
    deck: "W",
    number: 32,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use a Mill action space, you also get 1 <FOOD>."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W032_DriveBelt_impl = W032_DriveBelt.impl
