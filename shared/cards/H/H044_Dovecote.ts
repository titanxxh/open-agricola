import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'

const CARD_ID = 'H044_Dovecote'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (state.round >= 14) return
      return queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        startRound: 10,
        count: 5,
        resources: { food: 1 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H044_Dovecote = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Dovecote",
    deck: "H",
    number: 44,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> each on the remaining spaces for Rounds 10 to 14. At the start of these Rounds, you get the <FOOD>."],
    cost: { stone: 2 },
    vp: 2,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H044_Dovecote_impl = H044_Dovecote.impl
