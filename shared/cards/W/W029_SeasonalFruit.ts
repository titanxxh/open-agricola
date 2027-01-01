import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'W029_SeasonalFruit'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => futureMeeplesNode({
      cardId: CARD_ID,
      playerId: player.id,
      entries: [3, 6].map(offset => ({ round: state.round + offset, resources: { fruit: 1 } })),
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W029_SeasonalFruit = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Seasonal Fruit",
    deck: "W",
    number: 29,
    category: "CROP_PROVIDER",
    desc: ["Add 3 and 6 to the current Round and place 1 <FRUIT> on each corresponding Round space. At the start of these Rounds, you get the <FRUIT>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const W029_SeasonalFruit_impl = W029_SeasonalFruit.impl
