import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H108_Housekeeper'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onReturnHome: (_state, player) => {
      if (player.rooms === 2) return gainLeaf(CARD_ID, { food: 1 })
      if (player.rooms < 3 || player.houseType !== 'wood' || player.resources.grain < 1) return
      return {
        type: 'leaf',
        actionId: 'exchange',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { directTrade: { from: { grain: 1 }, to: { food: 3 }, sourceId: CARD_ID } },
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H108_Housekeeper = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Housekeeper",
    deck: "H",
    number: 108,
    category: "FOOD_PROVIDER",
    desc: ["In each Returning Home Phase, if your House has exactly 2 Rooms, you get 1 <FOOD> or, if your House has 3+ <WOOD> Rooms, you can exchange exactly 1 <GRAIN> for 3 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H108_Housekeeper_impl = H108_Housekeeper.impl
