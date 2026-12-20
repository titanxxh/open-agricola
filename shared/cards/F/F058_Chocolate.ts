import { defineMinorCard } from '../card-source'

export const F058_Chocolate = defineMinorCard({
  meta: {
    id: "F058_Chocolate",
    name: "Chocolate",
    deck: "F",
    number: 58,
    category: "FOOD_PROVIDER",
    desc: ["Place 4 <FOOD> from the general supply on this card. This <FOOD> can be used only to pay Occupation costs."],
    cost: {},
    prerequisite: "1 Major Improvement",
    implemented: false,
  },
})
