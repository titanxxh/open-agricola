import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'W045_RiversideGranary'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = player.canals?.length ?? 0
      return count > 0
        ? futureMeeplesNode({ cardId: CARD_ID, playerId: player.id, startRound: state.round + 1, count, resources: { food: 1 } })
        : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W045_RiversideGranary = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Riverside Granary",
    deck: "W",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next Round spaces, up to the number of Canal tokens in your Farmyard. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const W045_RiversideGranary_impl = W045_RiversideGranary.impl
