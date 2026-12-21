import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G005_ClayExchange'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { clay: 3 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G005_ClayExchange = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clay Exchange",
    deck: "G",
    number: 5,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 3 <CLAY>. (Effectively, you are exchanging 1 <REED> or <STONE> for 3 <CLAY>.)"],
    altCosts: [{ reed: 1 }, { stone: 1 }],
    passing: true,
  },
  impl: cardImpl,
})

export const G005_ClayExchange_impl = G005_ClayExchange.impl
