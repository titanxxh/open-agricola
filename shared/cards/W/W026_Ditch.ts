import { defineMinorCard } from '../card-source'

export const W026_Ditch = defineMinorCard({
  meta: {
    id: "W026_Ditch",
    name: "Ditch",
    deck: "W",
    number: 26,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you build 1 or more Canals, you can build 1 additional Canal for 1 <FOOD>."],
    cost: { clay: 2 },
    vp: 1,
    prerequisite: "1 Minor Improvement",
    requiresIrrigation: true,
    implemented: false,
  },
})
