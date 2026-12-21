import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F158_ShovelWorker'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onHarvestFieldPhase: (_state, player) => {
      const pastures = player.pastures.length
      if (pastures < 2) return
      return gainLeaf(CARD_ID, { food: Math.min(pastures, 5) - 1 })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl


export const F158_ShovelWorker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Shovel Worker",
    deck: "F",
    number: 158,
    category: "FOOD_PROVIDER",
    desc: ["In the Field Phase of each Harvest, if you have 2/3/4/5 Pastures, you get 1/2/3/4 <FOOD>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const F158_ShovelWorker_impl = F158_ShovelWorker.impl
