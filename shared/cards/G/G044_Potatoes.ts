import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { getFarmyardFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'G044_Potatoes'

const cardImpl = {
  prerequisiteCheck: player => getFarmyardFields(player).length >= 2,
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

export const G044_Potatoes = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Potatoes",
    deck: "G",
    number: 44,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 3 Round spaces. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "2 Field tiles",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G044_Potatoes_impl = G044_Potatoes.impl
