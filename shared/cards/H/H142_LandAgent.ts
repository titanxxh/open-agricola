import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H142_LandAgent'

const listener: CardListenerRegistration = {
  id: 'H142-land-agent-before-vegetable-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['vegetable-seeds'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { grain: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { vegetable: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H142_LandAgent = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Land Agent",
    deck: "H",
    number: 142,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <VEGETABLE>. Each time you use the __Vegetable Seeds__ action space, you also get 1 <GRAIN>."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const H142_LandAgent_impl = H142_LandAgent.impl
