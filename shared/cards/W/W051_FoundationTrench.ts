import { defineMinorCard } from '../card-source'

export const W051_FoundationTrench = defineMinorCard({
  meta: {
    id: "W051_FoundationTrench",
    name: "Foundation Trench",
    deck: "W",
    number: 51,
    category: "FARM_PLANNER",
    desc: ["Each time you build one or more Rooms, you can also build exactly 1 Canal at no cost."],
    cost: { clay: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
