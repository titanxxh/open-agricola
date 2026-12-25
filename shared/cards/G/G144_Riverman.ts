import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G144_Riverman'
const listener: CardListenerRegistration = {
  id: 'G144-riverman-before-placing-on-reed-bank',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['reed-bank'],
  requiresNewPlacement: true,
  handler: () => ({
    flow: {
      type: 'xor',
      optional: true,
      children: [
        gainLeaf(CARD_ID, { food: 2 }),
        payGainActionFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { reed: 1 } }),
      ],
    },
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G144_Riverman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Riverman",
    deck: "G",
    number: 144,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you place a Person on the __Reed Bank__ accumulation space, you can also either get 2 <FOOD> or pay 1 <FOOD> to get 1 additional <REED>."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const G144_Riverman_impl = G144_Riverman.impl
