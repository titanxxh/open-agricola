import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W118_Cidery'

const cardImpl = {
  prerequisiteCheck: player => (player.fruitTrees?.length ?? 0) >= 3,
  effect: {
    id: CARD_ID,
    onStartHarvest: () => gainLeaf(CARD_ID, { cider: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W118_Cidery = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cidery",
    deck: "W",
    number: 118,
    category: "GOODS_PROVIDER",
    desc: ["At the start of each Harvest, you get 1 <CIDER>."],
    cost: { wood: 3 },
    prerequisite: "3 Fruit Trees",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W118_Cidery_impl = W118_Cidery.impl
