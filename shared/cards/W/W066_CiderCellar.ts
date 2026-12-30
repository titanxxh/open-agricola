import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W066_CiderCellar'
const MAX_SCORE = 4

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => Math.min(player.resources.cider ?? 0, MAX_SCORE),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W066_CiderCellar = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cider Cellar",
    deck: "W",
    number: 66,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <CIDER> in your supply, up to 4 <SCORE>."],
    cost: { clay: 1 },
    vp: 1,
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W066_CiderCellar_impl = W066_CiderCellar.impl
