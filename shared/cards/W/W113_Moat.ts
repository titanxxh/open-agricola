import { defineMinorCard } from '../card-source'
import { getStoneHouseBonusScore } from '../helpers/stone-house-bonus'
import type { CardImpl } from '../registry'

const CARD_ID = 'W113_Moat'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => getStoneHouseBonusScore(player, CARD_ID),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W113_Moat = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Moat",
    deck: "W",
    number: 113,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <STONE> Room next to a Canal token. You can only use one card to get <SCORE> for your Stone House."],
    cost: { wood: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W113_Moat_impl = W113_Moat.impl
