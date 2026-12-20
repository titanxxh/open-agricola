import { defineMinorCard } from '../card-source'

export const G014_ExpansionPlans = defineMinorCard({
  meta: {
    id: "G014_ExpansionPlans",
    name: "Expansion Plans",
    deck: "G",
    number: 14,
    category: "FARM_PLANNER",
    desc: ["Add 4 to the current Round and place 1 <STONE> Room on the corresponding Round space. At the start of that Round, you can add that Room to your House at no cost."],
    cost: {},
    prerequisite: "Exactly 2 <STONE> Rooms",
    implemented: false,
  },
})
