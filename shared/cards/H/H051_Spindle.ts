import { defineMinorCard } from '../card-source'

export const H051_Spindle = defineMinorCard({
  meta: {
    id: "H051_Spindle",
    name: "Spindle",
    deck: "H",
    number: 51,
    category: "FOOD_PROVIDER",
    desc: ["You can immediately buy exactly 1 <SHEEP> for 1 <FOOD>. In the Field Phase of each Harvest, if you have at least 3 or 5 <SHEEP>, you get 1 or 2 <FOOD>, respectively."],
    cost: { wood: 1 },
    implemented: false,
  },
})
