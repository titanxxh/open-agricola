import { defineMinorCard } from '../card-source'
import { ALL_ANIMAL_KEYS } from '../../contract/animals'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F044_Haystack'

const cardImpl = {
  prerequisiteCheck: player => ALL_ANIMAL_KEYS.reduce((sum, animal) => sum + (player.resources[animal] ?? 0), 0) >= 7,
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
        resources: { food: 3 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F044_Haystack = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Haystack",
    deck: "F",
    number: 44,
    category: "FOOD_PROVIDER",
    desc: ["Place 3 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1 },
    prerequisite: "7 Animals",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F044_Haystack_impl = F044_Haystack.impl
