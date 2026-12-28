import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H043_CarpPond'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [3, 5, 7, 9, 11, 13].filter(round => round > state.round)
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

export const H043_CarpPond = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Carp Pond",
    deck: "H",
    number: 43,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each remaining odd-numbered Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    prerequisite: "1 Occupation and 1 Improvement",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H043_CarpPond_impl = H043_CarpPond.impl
