import { defineMinorCard } from '../card-source'

export const H071_LiquidManure = defineMinorCard({
  meta: {
    id: "H071_LiquidManure",
    name: "Liquid Manure",
    deck: "H",
    number: 71,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow, place 1 additional Good of the respective type in each newly planted <FIELD>."],
    cost: {},
    prerequisite: "4 Animals",
    implemented: false,
  },
})
