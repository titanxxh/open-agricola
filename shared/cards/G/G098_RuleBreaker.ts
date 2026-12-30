import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isFourPointCategory } from '../helpers/scoring-categories'

const CARD_ID = 'G098_RuleBreaker'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (state, _player, ctx) => (ctx.categories ?? [])
      .filter(category => isFourPointCategory(state, category.key) && category.total === 3).length,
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
