import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H005_ClayStorage'

const cardImpl = {
  prerequisiteCheck: player => player.resources.clay <= 2,
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const missing = 3 - player.resources.clay
      if (missing <= 0) return
      return gainLeaf(CARD_ID, { clay: missing })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H005_ClayStorage = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clay Storage",
    deck: "H",
    number: 5,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get <CLAY> until you have 3 <CLAY> in your supply."],
    cost: { food: 1 },
    prerequisite: "At most 2 Clay in your supply",
    passing: true,
  },
  impl: cardImpl,
})

export const H005_ClayStorage_impl = H005_ClayStorage.impl
