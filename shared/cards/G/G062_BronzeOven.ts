import { defineMinorCard } from '../card-source'

export const G062_BronzeOven = defineMinorCard({
  meta: {
    id: "G062_BronzeOven",
    name: "Bronze Oven",
    deck: "G",
    number: 62,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-1X> 6 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action. Each time you bake (including right now), all players can bake too.",
    ],
    cost: { clay: 2, stone: 2 },
    vp: 2,
    isBaking: true,
    implemented: false,
  },
})
