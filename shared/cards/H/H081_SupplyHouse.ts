import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H081_SupplyHouse'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBeforeStartOfTurn: (_state, player) => {
      const food = player.resources.food
      return gainLeaf(CARD_ID, food >= 6 ? { stone: 1 } : food >= 4 ? { reed: 1 } : food >= 2 ? { clay: 1 } : { wood: 1 })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H081_SupplyHouse = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Supply House",
    deck: "H",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Before the start of each Round, if you have 0-1/2-3/4-5/6+ <FOOD> in your supply, you get 1 <WOOD>/<CLAY>/<REED>/<STONE>."],
    cost: { wood: 5 },
    vp: 1,
  },
  impl: cardImpl,
})

export const H081_SupplyHouse_impl = H081_SupplyHouse.impl
