import { defineMinorCard } from '../card-source'

export const W099_SharedOasis = defineMinorCard({
  meta: {
    id: "W099_SharedOasis",
    name: "Shared Oasis",
    deck: "W",
    number: 99,
    category: "FARM_PLANNER",
    desc: ["As long as you have only one Pasture and it has access to water, you can hold 2 different Animal types in it."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
