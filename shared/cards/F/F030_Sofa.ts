import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F030_Sofa'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      if (player.rooms <= 2) return 4
      if (player.rooms === 3) return 2
      return 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F030_Sofa = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Sofa",
    deck: "F",
    number: 30,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if your House then has at most 2 or 3 Rooms, you get 4 or 2 <SCORE>, respectively."],
    cost: { reed: 1 },
    extraVp: true,
  },
  impl: cardImpl,
})

export const F030_Sofa_impl = F030_Sofa.impl
