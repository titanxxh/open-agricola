import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F045_UndisturbedPond'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = Math.min(state.round - 1, 14 - state.round)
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

export const F045_UndisturbedPond = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Undisturbed Pond",
    deck: "F",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next Round spaces, up to the number of completed Rounds. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F045_UndisturbedPond_impl = F045_UndisturbedPond.impl
