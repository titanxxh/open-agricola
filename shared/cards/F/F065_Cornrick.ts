import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F065_Cornrick'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [7, 9].filter(round => round > state.round)
      if (rounds.length === 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { grain: 1 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F065_Cornrick = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cornrick",
    deck: "F",
    number: 65,
    category: "CROP_PROVIDER",
    desc: ["Place 1 <GRAIN> each on the spaces for Rounds 7 and 9. At the start of these Rounds, you get the <GRAIN>."],
    cost: { food: 1 },
    prerequisite: "1 Field",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F065_Cornrick_impl = F065_Cornrick.impl
