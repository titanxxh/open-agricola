import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H165_Swineherd'

const listener: CardListenerRegistration = {
  id: 'H165-swineherd-before-pig-market',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['pig-market'],
  handler: context => {
    if (context.space?.id !== 'pig-market') return
    return { flow: gainLeaf(CARD_ID, { boar: 1, food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H165_Swineherd = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Swineherd",
    deck: "H",
    number: 165,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Pig Market__ accumulation space, you get an additional 1 <PIG> and 1 <FOOD>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H165_Swineherd_impl = H165_Swineherd.impl
