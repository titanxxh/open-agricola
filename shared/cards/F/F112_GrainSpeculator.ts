import { defineOccupationCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F112_GrainSpeculator'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [1, 3, 5].map(offset => state.round + offset).filter(round => round <= 14)
      if (rounds.length === 0) return
      return queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { grain: 1 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F112_GrainSpeculator = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Grain Speculator",
    deck: "F",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["Add 1, 3, and 5 to the current Round and place 1 <GRAIN> on each corresponding Round space. At the start of these Rounds, you get the <GRAIN>."],
    cost: {},
    players: "1+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F112_GrainSpeculator_impl = F112_GrainSpeculator.impl
