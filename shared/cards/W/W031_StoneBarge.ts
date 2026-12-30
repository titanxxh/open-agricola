import { defineMinorCard } from '../card-source'

export const W031_StoneBarge = defineMinorCard({
  meta: {
    id: "W031_StoneBarge",
    name: "Stone Barge",
    deck: "W",
    number: 31,
    category: "FARM_PLANNER",
    desc: ["Immediately renovate your House directly to <STONE>. (You must pay the renovation cost.)"],
    cost: {},
    prerequisite: "Wooden House next to 2+ Canals",
    requiresIrrigation: true,
    implemented: false,
  },
})
