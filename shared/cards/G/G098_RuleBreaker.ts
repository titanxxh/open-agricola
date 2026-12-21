import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G098_RuleBreaker'

const CATEGORIES_UP_TO_FOUR = ['fields', 'pastures', 'grains', 'vegetables', 'sheeps', 'boars', 'cattles', 'stables']

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, _player, ctx) => (ctx.categories ?? [])
      .filter(category => CATEGORIES_UP_TO_FOUR.includes(category.key) && category.total === 3).length,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G098_RuleBreaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Rule Breaker",
    deck: "G",
    number: 98,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each scoring category with a maximum of 4 <SCORE> in which you have scored exactly 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  impl: cardImpl,
})

export const G098_RuleBreaker_impl = G098_RuleBreaker.impl
