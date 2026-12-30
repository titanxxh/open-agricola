import { defineMinorCard } from '../card-source'

export const W015_FieldTrough = defineMinorCard({
  meta: {
    id: "W015_FieldTrough",
    name: "Field Trough",
    deck: "W",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["Each Pasture with access to water can hold 1 additional Animal."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
