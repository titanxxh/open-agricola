import { defineMinorCard } from '../card-source'

export const W041_RiverPebbles = defineMinorCard({
  meta: {
    id: "W041_RiverPebbles",
    name: "River Pebbles",
    deck: "W",
    number: 41,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you build 1 or more Canals, add 3 to the current Round and place 1 <STONE> on the corresponding Round space. At the start of that Round, you get the <STONE>."],
    cost: {},
    prerequisite: "2 Canal tokens",
    requiresIrrigation: true,
    implemented: false,
  },
})
