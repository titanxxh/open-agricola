import { defineMinorCard } from '../card-source'
import { MAX_FRUIT_TREE_WOOD } from '../../domain/fruit-trees'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W112_EarlyHarvest'
const MAX_FRUIT = 4

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const grown = (player.fruitTrees ?? []).filter(tree => tree.wood >= MAX_FRUIT_TREE_WOOD).length
      return grown > 0 ? gainLeaf(CARD_ID, { fruit: Math.min(grown, MAX_FRUIT) }) : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W112_EarlyHarvest = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Early Harvest",
    deck: "W",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["You immediately get 1 <FRUIT> for each level-4 Fruit Tree in your Farmyard, to a maximum of 4 <FRUIT>."],
    cost: { food: 2 },
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W112_EarlyHarvest_impl = W112_EarlyHarvest.impl
