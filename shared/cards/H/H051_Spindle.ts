import { defineMinorCard } from '../card-source'
import { getAssignedAnimalsByType } from '../../domain/animals'
import { gainLeaf, payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H051_Spindle'

export const H051_Spindle = defineMinorCard({
  meta: {
    id: "H051_Spindle",
    name: "Spindle",
    deck: "H",
    number: 51,
    category: "FOOD_PROVIDER",
    desc: ["You can immediately buy exactly 1 <SHEEP> for 1 <FOOD>. In the Field Phase of each Harvest, if you have at least 3 or 5 <SHEEP>, you get 1 or 2 <FOOD>, respectively."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: () => payGainFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { sheep: 1 } }),
      onHarvestFieldPhase: (state, player) => {
        const n = getAssignedAnimalsByType(player, state).sheep
        if (n >= 3) return gainLeaf(CARD_ID, { food: n >= 5 ? 2 : 1 })
      },
    },
  },
})
