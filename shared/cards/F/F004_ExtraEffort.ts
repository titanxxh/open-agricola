import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F004_ExtraEffort'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf' as const,
      actionId: 'improvement',
      optional: true,
      sourceCard: CARD_ID,
      actionContext: { trueAction: false },
      params: { types: ['major'] },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F004_ExtraEffort = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Extra Effort",
    deck: "F",
    number: 4,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately build a Major Improvement by paying its cost."],
    cost: { food: 1 },
    passing: true,
  },
  impl: cardImpl,
})

export const F004_ExtraEffort_impl = F004_ExtraEffort.impl
