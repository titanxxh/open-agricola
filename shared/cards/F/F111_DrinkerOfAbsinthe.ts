import { defineOccupationCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'F111_DrinkerOfAbsinthe'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const rounds = [7, 8, 9, 10, 11, 12, 13, 14].filter(round => round > state.round)
      if (rounds.length === 0) return
      return queueFutureMeeplesFlow(state, {
        cardId: CARD_ID,
        playerId: player.id,
        entries: rounds.map(round => ({ round, resources: { food: 1 } })),
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F111_DrinkerOfAbsinthe = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Drinker of Absinthe",
    deck: "F",
    number: 111,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> each on the spaces for Rounds 7 to 14. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    players: "1+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F111_DrinkerOfAbsinthe_impl = F111_DrinkerOfAbsinthe.impl
