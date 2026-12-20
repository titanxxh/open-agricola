import { defineMinorCard } from '../card-source'

export const F054_EdibleRoots = defineMinorCard({
  meta: {
    id: "F054_EdibleRoots",
    name: "Edible Roots",
    deck: "F",
    number: 54,
    category: "FOOD_PROVIDER",
    desc: ["Each time you harvest the last Good from a <FIELD> and place it in your supply, you get 1 <FOOD>."],
    cost: {},
    prerequisite: "3 Fields",
    implemented: false,
  },
})
