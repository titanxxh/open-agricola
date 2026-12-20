import { defineMinorCard } from '../card-source'

export const H005_ClayStorage = defineMinorCard({
  meta: {
    id: "H005_ClayStorage",
    name: "Clay Storage",
    deck: "H",
    number: 5,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get <CLAY> until you have 3 <CLAY> in your supply."],
    cost: { food: 1 },
    prerequisite: "At most 2 Clay in your supply",
    passing: true,
    implemented: false,
  },
})
