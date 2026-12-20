import { defineMinorCard } from '../card-source'

export const H062_RamMill = defineMinorCard({
  meta: {
    id: "H062_RamMill",
    name: "Ram Mill",
    deck: "H",
    number: 62,
    category: "FOOD_PROVIDER",
    desc: ["At any time, you can turn <GRAIN> into 2 <FOOD> each."],
    cost: { wood: 1, stone: 1 },
    vp: 2,
    implemented: false,
  },
})
