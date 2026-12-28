import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F043_StarClassificationMeal'

const cardImpl = {
  prerequisiteCheck: player => player.houseType === 'stone',
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = 14 - state.round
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

export const F043_StarClassificationMeal = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Star Classification Meal",
    deck: "F",
    number: 43,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "Stone House",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F043_StarClassificationMeal_impl = F043_StarClassificationMeal.impl
