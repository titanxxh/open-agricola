import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H031_TamePony'

const ANIMAL_CATEGORIES = ['sheeps', 'boars', 'cattles', 'horses']

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, _player, ctx) =>
      (ctx.categories ?? []).some(category => ANIMAL_CATEGORIES.includes(category.key) && category.total < 0) ? 2 : 0,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H031_TamePony = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Tame Pony",
    deck: "H",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you score negative <SCORE> for at least one type of Animal, you get 2 <SCORE>. (You still get the negative <SCORE> for the missing Animal types.)"],
    cost: {},
    extraVp: true,
  },
  impl: cardImpl,
})

export const H031_TamePony_impl = H031_TamePony.impl
