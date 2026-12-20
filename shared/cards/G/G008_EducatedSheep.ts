import { defineMinorCard } from '../card-source'

export const G008_EducatedSheep = defineMinorCard({
  meta: {
    id: "G008_EducatedSheep",
    name: "Educated Sheep",
    deck: "G",
    number: 8,
    category: "GOODS_PROVIDER",
    desc: [
      "Immediately choose two different options in any order:",
      "• 1 <GRAIN>",
      "• 2 <FOOD>",
      "• 1 <WOOD> <ARROW-1X> 1 <STABLE>",
      "• 1 <WOOD>/<CLAY>/<REED>/<STONE>",
    ],
    cost: { sheep: 1 },
    passing: true,
    implemented: false,
  },
})
