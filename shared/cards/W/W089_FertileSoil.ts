import { defineMinorCard } from '../card-source'

export const W089_FertileSoil = defineMinorCard({
  meta: {
    id: "W089_FertileSoil",
    name: "Fertile Soil",
    deck: "W",
    number: 89,
    category: "FARM_PLANNER",
    desc: ["Your <FIELD> tiles no longer require access to water for you to sow in them."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
