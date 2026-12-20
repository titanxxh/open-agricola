import { defineMinorCard } from '../card-source'

export const G057_MasterOven = defineMinorCard({
  meta: {
    id: "G057_MasterOven",
    name: "Master Oven",
    deck: "G",
    number: 57,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-2X> 5 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { clay: 2, stone: 2 },
    vp: 3,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    isBaking: true,
    implemented: false,
  },
})
