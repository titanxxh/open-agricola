import { defineOccupationCard } from '../card-source'
import { collectCardsAs } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'F133_Minimalist'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) =>
      [9, 6, 4, 2][new Set([...collectCardsAs(player, 'major'), ...collectCardsAs(player, 'minor')]).size] ?? 0,
  },
} satisfies CardImpl

export const F133_Minimalist = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Minimalist",
    deck: "F",
    number: 133,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have exactly 0/1/2/3 (Major and/or Minor) Improvements in front of you, you get 9/6/4/2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
  },
  impl: cardImpl,
})

export const F133_Minimalist_impl = F133_Minimalist.impl
