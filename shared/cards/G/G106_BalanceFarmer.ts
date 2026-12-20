import { defineOccupationCard } from '../card-source'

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
    implemented: false,
  },
})
