import { defineMinorCard } from '../card-source'
import { getMillLevel } from '../../domain/mills'
import type { CardImpl } from '../registry'

const CARD_ID = 'W056_MarketTollRights'

const ALL_SIDES = 4
const SCORE_BY_MILLS = [0, 1, 3, 5]

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const surrounded = (player.mills ?? []).filter(({ cardId }) => getMillLevel(player, cardId) === ALL_SIDES).length
      return SCORE_BY_MILLS[Math.min(surrounded, SCORE_BY_MILLS.length - 1)]!
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W056_MarketTollRights = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Market Toll Rights",
    deck: "W",
    number: 56,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have 1/2/3+ Mills that are next to 4 Canals each, you get 1/3/5 <SCORE>."],
    cost: { wood: 1, clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W056_MarketTollRights_impl = W056_MarketTollRights.impl
