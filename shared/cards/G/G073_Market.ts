import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G073_Market'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { grain: 1, vegetable: 1, food: 2 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G073_Market = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Market",
    deck: "G",
    number: 73,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <GRAIN>, 1 <VEGETABLE>, and 2 <FOOD>."],
    cost: { wood: 2, clay: 2 },
  },
  impl: cardImpl,
})

export const G073_Market_impl = G073_Market.impl
