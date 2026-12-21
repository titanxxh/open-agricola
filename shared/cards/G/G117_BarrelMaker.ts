import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G117_BarrelMaker'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvest: (_state, player) => {
      if (player.resources.wood < 7) return
      return gainLeaf(CARD_ID, { wood: 1, food: 2 })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G117_BarrelMaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Barrel Maker",
    deck: "G",
    number: 117,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of each Harvest, if you have at least 7 <WOOD>, you get 1 <WOOD> and 2 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G117_BarrelMaker_impl = G117_BarrelMaker.impl
