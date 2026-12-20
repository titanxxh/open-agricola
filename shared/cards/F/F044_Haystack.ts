import { defineMinorCard } from '../card-source'

export const F044_Haystack = defineMinorCard({
  meta: {
    id: "F044_Haystack",
    name: "Haystack",
    deck: "F",
    number: 44,
    category: "FOOD_PROVIDER",
    desc: ["Place 3 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1 },
    prerequisite: "7 Animals",
    implemented: false,
  },
})
