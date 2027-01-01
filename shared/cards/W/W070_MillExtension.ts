import { defineMinorCard } from '../card-source'
import { getNextConnectedPositions } from '../../domain/farmyard-geometry'
import type { CardImpl } from '../registry'

const CARD_ID = 'W070_MillExtension'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: 1 } },
    }),
    computeBonusScore: (_state, player) => getNextConnectedPositions(player.mills ?? [], player.roomTiles).length > 0 ? 3 : 0,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W070_MillExtension = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Mill Extension",
    deck: "W",
    number: 70,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you can immediately build 1 Canal at no cost. During scoring, if there is at least 1 Mill adjacent to your House, you get 3 <SCORE>."],
    cost: { stone: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W070_MillExtension_impl = W070_MillExtension.impl
