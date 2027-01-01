import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'W092_LocalMarket'

const listener: CardListenerRegistration = {
  id: 'W092-local-market-before-day-laborer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['day-laborer'],
  handler: () => ({
    sourceCard: CARD_ID,
    flow: { type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, optional: true, actionContext: { tradeIds: [CARD_ID] } },
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W092_LocalMarket = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Local Market",
    deck: "W",
    number: 92,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you can use this card to exchange any number of Goods as follows:", "<FRUIT> <ARROW> <SHEEP>   <CIDER> <ARROW> <VEGETABLE>", "<CIDER> <ARROW> <PIG>   <FRUIT> & <CIDER> <ARROW> <CATTLE>"],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    exchanges: [
      { from: { fruit: 1 }, to: { sheep: 1 }, sourceId: CARD_ID, triggers: [] },
      { from: { cider: 1 }, to: { vegetable: 1 }, sourceId: CARD_ID, triggers: [] },
      { from: { cider: 1 }, to: { boar: 1 }, sourceId: CARD_ID, triggers: [] },
      { from: { fruit: 1, cider: 1 }, to: { cattle: 1 }, sourceId: CARD_ID, triggers: [] },
    ],
  },
  impl: cardImpl,
})

export const W092_LocalMarket_impl = W092_LocalMarket.impl
