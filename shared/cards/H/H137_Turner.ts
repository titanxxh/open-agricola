import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H137_Turner'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { wood: 3 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H137_Turner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Turner",
    deck: "H",
    number: 137,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 3 <WOOD>. At any time, you can use this card to turn <WOOD> into 1 <FOOD> each."],
    cost: {},
    players: "3+",
    exchanges: [
      { from: { wood: 1 }, to: { food: 1 }, triggers: ['anytime'] },
    ],
  },
  impl: cardImpl,
})

export const H137_Turner_impl = H137_Turner.impl
