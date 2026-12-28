import { defineMinorCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'D057_WholesaleMarket'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (state, player) => {
    const count = 14 - state.round
    if (count <= 0) return
    return queueFutureMeeplesFlow(state, {
      cardId: CARD_ID,
      playerId: player.id,
      startRound: state.round + 1,
      count,
      resources: { food: 1 },
    })
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D057_WholesaleMarket = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Wholesale Market',
    deck: 'D',
    number: 57,
    category: 'FOOD_PROVIDER',
    desc: ['Place 1 <FOOD> on each remaining round space. At the start of these rounds, you get the <FOOD>.'],
    cost: { wood: 2, vegetable: 2 },
    vp: 3,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const D057_WholesaleMarket_impl = D057_WholesaleMarket.impl
