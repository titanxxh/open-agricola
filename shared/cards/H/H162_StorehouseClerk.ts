import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H162_StorehouseClerk'

const THRESHOLDS = { stone: 5, reed: 5, clay: 6, wood: 7 } as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBeforeStartOfTurn: (_state, player) => {
      const kinds = (['stone', 'reed', 'clay', 'wood'] as const)
        .filter(kind => player.resources[kind] >= THRESHOLDS[kind])
      if (kinds.length === 0) return
      return gainLeaf(CARD_ID, Object.fromEntries(kinds.map(kind => [kind, 1])))
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H162_StorehouseClerk = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Storehouse Clerk",
    deck: "H",
    number: 162,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Before the start of each Round, if you have at least 5 <STONE>, 5 <REED>, 6 <CLAY>, and/or 7 <WOOD> in your supply, you get 1 Building Resource of each applicable type."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H162_StorehouseClerk_impl = H162_StorehouseClerk.impl
