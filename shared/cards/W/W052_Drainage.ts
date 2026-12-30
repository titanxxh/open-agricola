import { defineMinorCard } from '../card-source'

export const W052_Drainage = defineMinorCard({
  meta: {
    id: "W052_Drainage",
    name: "Drainage",
    deck: "W",
    number: 52,
    category: "FARM_PLANNER",
    desc: ["Each time after you build a <STABLE> on a Farmyard space with access to water, you can also build 1 Canal at no cost."],
    cost: { clay: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
