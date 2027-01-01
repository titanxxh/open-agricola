import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W049_KneadingBoard'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvestFieldPhase: (_state, { resources }) => resources.grain > 0 && (resources.fruit ?? 0) > 0
      ? gainLeaf(CARD_ID, { food: 1 })
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W049_KneadingBoard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Kneading Board",
    deck: "W",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["At the end of the Field Phase of each Harvest, if you have at least 1 <GRAIN> and 1 <FRUIT> in your supply, you get 1 <FOOD>."],
    cost: { food: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W049_KneadingBoard_impl = W049_KneadingBoard.impl
