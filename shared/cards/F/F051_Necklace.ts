import { defineMinorCard } from '../card-source'

export const F051_Necklace = defineMinorCard({
  meta: {
    id: "F051_Necklace",
    name: "Necklace",
    deck: "F",
    number: 51,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before each Returning Home Phase, if 2 of your People occupy 2 orthogonally adjacent action spaces, you get 1 <FOOD>."],
    cost: { stone: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
