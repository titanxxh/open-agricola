import { defineMinorCard } from '../card-source'

export const G063_PrivateOven = defineMinorCard({
  meta: {
    id: "G063_PrivateOven",
    name: "Private Oven",
    deck: "G",
    number: 63,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-1X> 5 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { clay: 2, stone: 1 },
    vp: 2,
    prerequisite: "1 Stable",
    isBaking: true,
    implemented: false,
  },
})
