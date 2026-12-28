import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'

const CARD_ID = 'F070_FlowerPots'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (state.round > 6) return
      return queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        entries: [{ round: 8, resources: { vegetable: 1 } }],
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F070_FlowerPots = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Flower Pots",
    deck: "F",
    number: 70,
    category: "CROP_PROVIDER",
    desc: ["If you play this card in Round 6 or before, place 1 <VEGETABLE> on the space for Round 8. At the start of that Round, you get the <VEGETABLE>."],
    cost: { clay: 1 },
    vp: 1,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F070_FlowerPots_impl = F070_FlowerPots.impl
