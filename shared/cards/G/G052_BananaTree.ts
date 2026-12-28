import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'G052_BananaTree'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = Math.min(7, 14 - state.round)
      if (count <= 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        startRound: state.round + 1,
        count,
        resources: { food: 1 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G052_BananaTree = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Banana Tree",
    deck: "G",
    number: 52,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 7 Round spaces. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1, clay: 1 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G052_BananaTree_impl = G052_BananaTree.impl
