import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H045_GoosePond'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = Math.min(3, 14 - state.round)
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

export const H045_GoosePond = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Goose Pond",
    deck: "H",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 3 Round spaces. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H045_GoosePond_impl = H045_GoosePond.impl
