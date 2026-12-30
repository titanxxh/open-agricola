import { defineMinorCard } from '../card-source'

export const W064_Rushes = defineMinorCard({
  meta: {
    id: "W064_Rushes",
    name: "Rushes",
    deck: "W",
    number: 64,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Once per Round, when you build a Canal next to a <FIELD> tile, you immediately get 1 <REED>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
