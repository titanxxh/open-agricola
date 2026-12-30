import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W017_StaffPole'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const canals = player.canals?.length ?? 0
      return canals > 0 ? gainLeaf(CARD_ID, { clay: canals }) : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W017_StaffPole = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Staff Pole",
    deck: "W",
    number: 17,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get a number of <CLAY> equal to the number of Canals on your Farm."],
    cost: { stone: 1 },
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W017_StaffPole_impl = W017_StaffPole.impl
