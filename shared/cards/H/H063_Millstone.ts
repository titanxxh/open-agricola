import { defineMinorCard } from '../card-source'

export const H063_Millstone = defineMinorCard({
  meta: {
    id: "H063_Millstone",
    name: "Millstone",
    deck: "H",
    number: 63,
    category: "FOOD_PROVIDER",
    desc: ["Each time you take a __Bake Bread__ action turning at least 1 <GRAIN> into <FOOD>, you get 2 additional <FOOD>."],
    cost: { stone: 1 },
    implemented: false,
  },
})
