import { defineMinorCard } from '../card-source'

export const H061_SimpleFireplace = defineMinorCard({
  meta: {
    id: "H061_SimpleFireplace",
    name: "Simple Fireplace",
    deck: "H",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<VEGETABLE> <ARROW> 2 <FOOD>   <PIG> <ARROW> 2 <FOOD>",
      "<SHEEP> <ARROW> 1 <FOOD>   <CATTLE> <ARROW> 3 <FOOD>",
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW> 2 <FOOD>",
    ],
    cost: { clay: 1 },
    vp: 1,
    isBaking: true,
    isCookery: true,
    implemented: false,
  },
})
