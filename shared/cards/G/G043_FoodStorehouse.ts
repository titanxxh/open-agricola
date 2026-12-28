import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'G043_FoodStorehouse'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [8, 10, 12, 14].filter(round => round > state.round)
      if (rounds.length === 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { food: 2 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G043_FoodStorehouse = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Food Storehouse",
    deck: "G",
    number: 43,
    category: "FOOD_PROVIDER",
    desc: ["Place 2 <FOOD> on each of the remaining spaces for Rounds 8, 10, 12, and 14. At the start of these Rounds, you get the <FOOD>."],
    altCosts: [{ wood: 3 }, { clay: 3 }],
    vp: 1,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G043_FoodStorehouse_impl = G043_FoodStorehouse.impl
