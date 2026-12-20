import { defineMinorCard } from '../card-source'

export const H043_CarpPond = defineMinorCard({
  meta: {
    id: "H043_CarpPond",
    name: "Carp Pond",
    deck: "H",
    number: 43,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each remaining odd-numbered Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    prerequisite: "1 Occupation and 1 Improvement",
    implemented: false,
  },
})
