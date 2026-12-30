import { defineMinorCard } from '../card-source'

export const W055_EmergencyOverflow = defineMinorCard({
  meta: {
    id: "W055_EmergencyOverflow",
    name: "Emergency Overflow",
    deck: "W",
    number: 55,
    category: "FARM_PLANNER",
    desc: ["Immediately build 1 Canal at no cost."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
