import { defineMinorCard } from '../card-source'
import { countCanalsLeftInSupply, getCanalEdgesInReach } from '../../domain/canals'
import type { CardImpl } from '../registry'

const CARD_ID = 'W055_EmergencyOverflow'

const cardImpl = {
  prerequisiteCheck: (player, state) =>
    countCanalsLeftInSupply(state?.players ?? []) > 0 && getCanalEdgesInReach(player, 1).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, actionContext: { exactCost: { max: 1 } } }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W055_EmergencyOverflow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Emergency Overflow",
    deck: "W",
    number: 55,
    category: "FARM_PLANNER",
    desc: ["Immediately build 1 Canal at no cost."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W055_EmergencyOverflow_impl = W055_EmergencyOverflow.impl
