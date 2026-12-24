import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F006_PrizeWinningSheep'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'xor' as const,
      children: [
        gainLeaf(CARD_ID, { wood: 1 }),
        gainLeaf(CARD_ID, { clay: 1 }),
        gainLeaf(CARD_ID, { reed: 1 }),
        gainLeaf(CARD_ID, { stone: 1 }),
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F006_PrizeWinningSheep = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Prize-Winning Sheep",
    deck: "F",
    number: 6,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 1 Building Resource of your choice."],
    cost: {},
    prerequisite: "1 Sheep",
    passing: true,
  },
  impl: cardImpl,
})

export const F006_PrizeWinningSheep_impl = F006_PrizeWinningSheep.impl
