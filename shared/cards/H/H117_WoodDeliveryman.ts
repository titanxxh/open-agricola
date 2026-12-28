import { defineOccupationCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H117_WoodDeliveryman'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [8, 9, 10, 11, 12, 13, 14].filter(round => round > state.round)
      if (rounds.length === 0) return
      return queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { wood: 1 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H117_WoodDeliveryman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Wood Deliveryman",
    deck: "H",
    number: 117,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <WOOD> on each remaining space for Rounds 8 to 14. At the start of these Rounds, you get the <WOOD>."],
    cost: {},
    players: "1+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H117_WoodDeliveryman_impl = H117_WoodDeliveryman.impl
