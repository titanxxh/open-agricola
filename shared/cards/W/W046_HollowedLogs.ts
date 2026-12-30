import { defineMinorCard } from '../card-source'

export const W046_HollowedLogs = defineMinorCard({
  meta: {
    id: "W046_HollowedLogs",
    name: "Hollowed Logs",
    deck: "W",
    number: 46,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you use a <WOOD> accumulation space, you can pay exactly 1 <WOOD> to build 1 Canal. If you do, place the <WOOD> on the accumulation space."],
    cost: { food: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
