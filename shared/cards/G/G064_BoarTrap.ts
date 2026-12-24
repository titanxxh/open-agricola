import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G064_BoarTrap'

const listener: CardListenerRegistration = {
  id: 'G064-boar-trap-before-grain-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['grain-seeds'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { boar: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G064_BoarTrap = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Boar Trap",
    deck: "G",
    number: 64,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Grain Seeds__ action space, you also get 1 <PIG>."],
    cost: { wood: 2 },
  },
  impl: cardImpl,
})

export const G064_BoarTrap_impl = G064_BoarTrap.impl
