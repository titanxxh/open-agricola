import { defineMinorCard } from '../card-source'

export const W124_WattleFence = defineMinorCard({
  meta: {
    id: "W124_WattleFence",
    name: "Wattle Fence",
    deck: "W",
    number: 124,
    category: "FARM_PLANNER",
    desc: ["Each time you build <FENCE>, you can build a number of <FENCE> at no cost, up to the number of Fruit Trees in your Farmyard."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
    implemented: false,
  },
})
