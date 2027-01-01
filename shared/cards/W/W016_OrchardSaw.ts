import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isWoodAccumulationSpace } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W016_OrchardSaw'

const listener: CardListenerRegistration = {
  id: 'W016-orchard-saw-before-wood-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ space }) => isWoodAccumulationSpace(space) && (space.resources.wood ?? 0) >= 4
    ? { flow: gainLeaf(CARD_ID, { fruit: 1 }), sourceCard: CARD_ID }
    : undefined,
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W016_OrchardSaw = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Orchard Saw",
    deck: "W",
    number: 16,
    category: "CROP_PROVIDER",
    desc: ["Each time you use a <WOOD> accumulation space with at least 4 <WOOD> on it, you also get 1 <FRUIT>."],
    cost: { food: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W016_OrchardSaw_impl = W016_OrchardSaw.impl
