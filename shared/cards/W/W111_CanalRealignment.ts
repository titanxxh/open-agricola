import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W111_CanalRealignment'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'reroute-canals', sourceCard: CARD_ID, optional: true, actionContext: { placeAgain: true, max: 6 },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W111_CanalRealignment = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Canal Realignment",
    deck: "W",
    number: 111,
    category: "FARM_PLANNER",
    desc: ["Displace up to 6 Canals in your Farmyard. (Afterwards, your Canals must be connected and your Mills must have access to water.)"],
    cost: {},
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W111_CanalRealignment_impl = W111_CanalRealignment.impl
