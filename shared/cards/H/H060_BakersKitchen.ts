import { defineMinorCard } from '../card-source'

export const H060_BakersKitchen = defineMinorCard({
  meta: {
    id: "H060_BakersKitchen",
    name: "Baker’s Kitchen",
    deck: "H",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-2X> 5 <FOOD>",
      "When you play this card, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { stone: 2 },
    vp: 4,
    prerequisite: "Return any Oven",
    isBaking: true,
    implemented: false,
  },
})
