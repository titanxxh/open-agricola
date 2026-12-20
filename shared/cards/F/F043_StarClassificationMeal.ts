import { defineMinorCard } from '../card-source'

export const F043_StarClassificationMeal = defineMinorCard({
  meta: {
    id: "F043_StarClassificationMeal",
    name: "Star Classification Meal",
    deck: "F",
    number: 43,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "Stone House",
    implemented: false,
  },
})
