import { defineMinorCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'B066_SackCart'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (state, player) => {
    return queueFutureMeeplesFlow(state, {
      cardId: CARD_ID,
      playerId: player.id,
      entries: [
        { round: 5, resources: { grain: 1 } },
        { round: 8, resources: { grain: 1 } },
        { round: 11, resources: { grain: 1 } },
        { round: 14, resources: { grain: 1 } },
      ].filter((e) => e.round > state.round),
    })
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B066_SackCart = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Sack Cart',
    deck: 'B',
    number: 66,
    category: 'CROP_PROVIDER',
    desc: ['Place 1 <GRAIN> each on the remaining spaces for rounds 5, 8, 11, and 14. At the start of these rounds, you get the <GRAIN>.'],
    cost: { wood: 2 },
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const B066_SackCart_impl = B066_SackCart.impl
