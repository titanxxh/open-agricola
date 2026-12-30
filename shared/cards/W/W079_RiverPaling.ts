import { defineMinorCard } from '../card-source'

export const W079_RiverPaling = defineMinorCard({
  meta: {
    id: "W079_RiverPaling",
    name: "River Paling",
    deck: "W",
    number: 79,
    category: "FARM_PLANNER",
    desc: ["Place 1 Canal on each of the next 3 odd-numbered Round spaces. At the start of these Rounds, you can build the respective Canal at no cost."],
    cost: { food: 1 },
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
    implemented: false,
  },
})
