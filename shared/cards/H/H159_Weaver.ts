import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H159_Weaver'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { sheep: 1 }),
    onWorkStart: (_state, player) => player.resources.sheep >= 2 ? gainLeaf(CARD_ID, { food: 1 }) : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H159_Weaver = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Weaver",
    deck: "H",
    number: 159,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <SHEEP>. At the start of each Work Phase, if you have at least 2 <SHEEP>, you get 1 <FOOD>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H159_Weaver_impl = H159_Weaver.impl
