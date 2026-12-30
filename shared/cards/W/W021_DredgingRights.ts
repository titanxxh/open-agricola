import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W021_DredgingRights'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { cider: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W021_DredgingRights = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Dredging Rights",
    deck: "W",
    number: 21,
    category: "GOODS_PROVIDER",
    desc: ["You immediately get 1 <CIDER>."],
    cost: { wood: 1 },
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W021_DredgingRights_impl = W021_DredgingRights.impl
