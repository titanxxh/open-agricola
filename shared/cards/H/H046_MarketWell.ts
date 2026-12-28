import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H046_MarketWell'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [2, 3, 4, 5, 6, 7].map(offset => state.round + offset).filter(round => round <= 14)
      if (rounds.length === 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { food: 1 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H046_MarketWell = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Market Well",
    deck: "H",
    number: 46,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 7 Round spaces, except the immediate next one. At the start of these Rounds, you get the <FOOD>."],
    cost: { stone: 3 },
    vp: 3,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H046_MarketWell_impl = H046_MarketWell.impl
