import { defineMinorCard } from '../card-source'

export const W115_ReclaimedOrchard = defineMinorCard({
  meta: {
    id: "W115_ReclaimedOrchard",
    name: "Reclaimed Orchard",
    deck: "W",
    number: 115,
    category: "FARM_PLANNER",
    desc: ["Once per Round, when you cut down a level-4 Fruit Tree, you can pay 1 <CLAY> to immediately plow 1 <FIELD> in that Farmyard space."],
    cost: {},
    prerequisite: "5 Canal tokens",
    requiresIrrigation: true,
    implemented: false,
  },
})
