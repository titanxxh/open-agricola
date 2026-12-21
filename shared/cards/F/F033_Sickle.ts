import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F033_Sickle'

const SCORED_CATEGORIES = ['fields', 'grains', 'vegetables']

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, _player, ctx) =>
      SCORED_CATEGORIES.every((key) => (ctx.categories ?? []).some((category) => category.key === key && category.total >= 4))
        ? 3
        : 0,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F033_Sickle = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Sickle",
    deck: "F",
    number: 33,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you score the maximum number of <SCORE> for <FIELD>, <GRAIN>, and <VEGETABLE>, you get 3 <SCORE>."],
    cost: { wood: 1 },
    extraVp: true,
  },
  impl: cardImpl,
})

export const F033_Sickle_impl = F033_Sickle.impl
