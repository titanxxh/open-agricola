import { defineMinorCard } from '../card-source'

export const F060_StoneKitchen = defineMinorCard({
  meta: {
    id: "F060_StoneKitchen",
    name: "Stone Kitchen",
    deck: "F",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<VEGETABLE> <ARROW> 4 <FOOD>   <PIG> <ARROW> 3 <FOOD>",
      "<SHEEP> <ARROW> 2 <FOOD>   <CATTLE> <ARROW> 4 <FOOD>",
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW> 3 <FOOD>",
    ],
    cost: { stone: 3 },
    vp: 2,
    isBaking: true,
    isCookery: true,
    implemented: false,
  },
})
