import { defineMinorCard } from '../card-source'

export const H059_MilkingShed = defineMinorCard({
  meta: {
    id: "H059_MilkingShed",
    name: "Milking Shed",
    deck: "H",
    number: 59,
    category: "FOOD_PROVIDER",
    desc: ["At the start of the Field Phase of each Harvest, you get 1 <FOOD> for each 5th <SHEEP> and for each 3rd <CATTLE> in play (on all Farms combined)."],
    cost: { clay: 1, stone: 2 },
    vp: 2,
    implemented: false,
  },
})
