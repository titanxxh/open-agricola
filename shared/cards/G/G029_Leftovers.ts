import { defineMinorCard } from '../card-source'

export const G029_Leftovers = defineMinorCard({
  meta: {
    id: "G029_Leftovers",
    name: "Leftovers",
    deck: "G",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["At the end of each Feeding Phase, you can place 1 <FOOD> from your supply in a Pasture without <FOOD>. During scoring, each such <FOOD> is worth 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
