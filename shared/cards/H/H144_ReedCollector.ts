import { defineOccupationCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H144_ReedCollector'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) =>
      queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        startRound: state.round + 1,
        count: 4,
        resources: { reed: 1 },
      }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H144_ReedCollector = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Reed Collector",
    deck: "H",
    number: 144,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <REED> on each of the next 4 Round spaces. At the start of these Rounds, you get the <REED>."],
    cost: {},
    players: "3+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H144_ReedCollector_impl = H144_ReedCollector.impl
