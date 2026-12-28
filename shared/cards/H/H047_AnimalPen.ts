import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H047_AnimalPen'

const cardImpl = {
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
        resources: { food: 2 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H047_AnimalPen = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Animal Pen",
    deck: "H",
    number: 47,
    category: "FOOD_PROVIDER",
    desc: ["Place 2 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H047_AnimalPen_impl = H047_AnimalPen.impl
