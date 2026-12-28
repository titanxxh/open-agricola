import { defineMinorCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'G074_Sapling'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) =>
      queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        startRound: state.round + 5,
        count: 1,
        resources: { wood: 6 },
      }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G074_Sapling = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Sapling",
    deck: "G",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Add 5 to the current Round and place 6 <WOOD> on the corresponding Round space. At the start of that Round, you get the <WOOD>."],
    cost: { wood: 2 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G074_Sapling_impl = G074_Sapling.impl
