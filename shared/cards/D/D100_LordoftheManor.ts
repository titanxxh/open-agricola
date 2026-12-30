import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isFourPointCategory } from '../helpers/scoring-categories'

const CARD_ID = 'D100_LordoftheManor'

const cardImpl = {
  effect: {
  id: CARD_ID,
  computeBonusScore: (state, _player, ctx) =>
    (ctx.categories ?? []).filter((cat) => isFourPointCategory(state, cat.key) && cat.total >= 4).length,
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D100_LordoftheManor = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Lord of the Manor",
    deck: "D",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 bonus <SCORE> for each scoring category in which you score the maximum 4 points. (The bonus <SCORE> is also awarded for 4 fenced <STABLE>.)"],
    cost: {},
    players: "1+",
    extraVp: true,
  },
  impl: cardImpl,
})

export const D100_LordoftheManor_impl = D100_LordoftheManor.impl
