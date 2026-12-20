import { defineMinorCard } from '../card-source'

export const F062_BeehiveOven = defineMinorCard({
  meta: {
    id: "F062_BeehiveOven",
    name: "Beehive Oven",
    deck: "F",
    number: 62,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW> 4 <FOOD>",
      "When you build this Improvement, you can immediately take a __Bake Bread__ action. Each time you __Bake Bread__ not using this card, you also get 1 <FOOD>.",
    ],
    cost: { stone: 2 },
    vp: 1,
    isBaking: true,
    implemented: false,
  },
})
