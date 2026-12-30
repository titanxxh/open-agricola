import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W061_Brushwood'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const trees = player.fruitTrees?.length ?? 0
      return trees > 0 ? gainLeaf(CARD_ID, { wood: trees }) : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W061_Brushwood = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Brushwood",
    deck: "W",
    number: 61,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get a number of <WOOD> equal to the number of Fruit Trees in your Farmyard."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W061_Brushwood_impl = W061_Brushwood.impl
