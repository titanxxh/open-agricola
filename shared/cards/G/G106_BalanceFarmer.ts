import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G106_BalanceFarmer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: (_state, { resources: { wood, clay, reed, stone } }) => {
      const amounts = [wood, clay, reed, stone].filter(n => n > 0)
      const size = Math.max(0, ...amounts.map(n => amounts.filter(m => m === n).length))
      if (size > 1) return gainLeaf(CARD_ID, { food: size - 1 })
    },
  },
} satisfies CardImpl

export const G106_BalanceFarmer = defineOccupationCard({
  meta: {
    id: "G106_BalanceFarmer",
    name: "Balance Farmer",
    deck: "G",
    number: 106,
    category: "FOOD_PROVIDER",
    desc: ["At the start of each Round, if you have the same number of Building Resources of 2/3/4 types, you get 1/2/3 <FOOD>. Building Resources that you do not have do not count."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G106_BalanceFarmer_impl = G106_BalanceFarmer.impl
