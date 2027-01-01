import { defineMinorCard } from '../card-source'
import { payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W019_CiderTasting'

const cardImpl = {
  prerequisiteCheck: ({ fruitTrees = [] }) => fruitTrees.length >= 1,
  effect: {
    id: CARD_ID,
    onWorkStart: () => payGainFlow({ cardId: CARD_ID, cost: { cider: 1 }, gain: { score: 1 } }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W019_CiderTasting = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cider Tasting",
    deck: "W",
    number: 19,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Work Phase, you can use this card to exchange exactly 1 <CIDER> for 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "1 Fruit Tree",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W019_CiderTasting_impl = W019_CiderTasting.impl
