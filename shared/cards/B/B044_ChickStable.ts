import { defineMinorCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'B044_ChickStable'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (state, player) => {
    const base = state.round
    return queueFutureMeeplesFlow(state, {
      cardId: CARD_ID,
      playerId: player.id,
      entries: [
        { round: base + 3, resources: { food: 2 } },
        { round: base + 4, resources: { food: 2 } },
      ],
    })
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B044_ChickStable = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Chick Stable',
    deck: 'B',
    number: 44,
    category: 'FOOD_PROVIDER',
    desc: ['Add 3 and 4 to the current round and place 2 <FOOD> on each corresponding round space. At the start of these rounds, you get the <FOOD>.'],
    cost: {},
    altCosts: [{ wood: 1 }, { clay: 1 }],
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const B044_ChickStable_impl = B044_ChickStable.impl
