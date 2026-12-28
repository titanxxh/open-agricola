import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'G091_RestlessFather'

const listener: CardListenerRegistration = {
  id: 'G091-restless-father-after-family-growth',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['family-growth'],
  requiresTrueAction: true,
  handler: () => ({
    flow: { type: 'leaf', actionId: 'plow', optional: true, sourceCard: CARD_ID },
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G091_RestlessFather = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Restless Father",
    deck: "G",
    number: 91,
    category: "FARM_PLANNER",
    desc: ["Each time after you take a __Family Growth__ action, you can also plow 1 <FIELD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G091_RestlessFather_impl = G091_RestlessFather.impl
