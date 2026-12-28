import { defineOccupationCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F143_StoneDeliveryman'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [8, 10, 12, 14].filter(round => round > state.round)
      if (rounds.length === 0) return
      return queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { stone: 1 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F143_StoneDeliveryman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Stone Deliveryman",
    deck: "F",
    number: 143,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <STONE> on each of the spaces for Rounds 8, 10, 12, and 14. At the start of these Rounds, you get the <STONE>."],
    cost: {},
    players: "3+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F143_StoneDeliveryman_impl = F143_StoneDeliveryman.impl
