import { defineMinorCard } from '../card-source'
import type { CardExchange } from '../../contract/cards'
import type { CardListenerRegistration } from '../card-listeners'
import { playerHasCardCapability } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'F059_BakedPotatoes'

const exchange: CardExchange = {
  from: { vegetable: 1 },
  to: { food: 4 },
  sourceId: CARD_ID,
  triggers: ['anytime'],
}

const listener: CardListenerRegistration = {
  id: 'F059-baked-potatoes-compute-exchanges',
  cardIds: [CARD_ID],
  phases: ['computeExchanges'],
  actions: ['compute-exchanges'],
  handler: context => {
    const window = (context.extraData as { window?: string } | undefined)?.window
    if (window !== 'anytime' || !playerHasCardCapability(context.player, 'ovenIdentity')) return
    return { extraExchanges: [exchange], sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F059_BakedPotatoes = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Baked Potatoes",
    deck: "F",
    number: 59,
    category: "FOOD_PROVIDER",
    desc: ["As long as you have an Oven, at any time, you can turn 1 <VEGETABLE> into 4 <FOOD>."],
    cost: {},
  },
  impl: cardImpl,
})

export const F059_BakedPotatoes_impl = F059_BakedPotatoes.impl
