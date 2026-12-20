import { defineMinorCard } from '../card-source'

export const H050_Spices = defineMinorCard({
  meta: {
    id: "H050_Spices",
    name: "Spices",
    deck: "H",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use a Cooking Improvement to turn 1 <VEGETABLE>, <CATTLE>, or <PIG> into <FOOD>, you get 1 additional <FOOD>."],
    cost: {},
    implemented: false,
  },
})
