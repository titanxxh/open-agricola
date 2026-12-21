import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H006_HelpfulNeighbors'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'xor' as const,
      children: [
        gainLeaf(CARD_ID, { stone: 1 }),
        gainLeaf(CARD_ID, { reed: 1 }),
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H006_HelpfulNeighbors = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Helpful Neighbors",
    deck: "H",
    number: 6,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get your choice of 1 <STONE> or 1 <REED>."],
    altCosts: [{ wood: 1 }, { clay: 1 }],
    passing: true,
  },
  impl: cardImpl,
})

export const H006_HelpfulNeighbors_impl = H006_HelpfulNeighbors.impl
