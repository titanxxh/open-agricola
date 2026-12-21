import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStableCountForCards } from '../../domain/stables'

const CARD_ID = 'F032_Hayloft'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const stables = getStableCountForCards(player)
      if (stables >= 4) return 2
      if (stables >= 3) return 1
      return 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F032_Hayloft = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Hayloft",
    deck: "F",
    number: 32,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have 3 or 4 <STABLE>, you get 1 or 2 <SCORE>, respectively."],
    cost: { wood: 1 },
    extraVp: true,
  },
  impl: cardImpl,
})

export const F032_Hayloft_impl = F032_Hayloft.impl
