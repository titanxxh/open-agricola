import { defineMinorCard } from '../card-source'

export const G061_PaperOven = defineMinorCard({
  meta: {
    id: "G061_PaperOven",
    name: "Paper Oven",
    deck: "G",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<REED> & <GRAIN> <ARROW-1X> 6 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { clay: 2 },
    vp: 1,
    isBaking: true,
    implemented: false,
  },
})
