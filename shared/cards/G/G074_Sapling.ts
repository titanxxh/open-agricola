import { defineMinorCard } from '../card-source'

export const G074_Sapling = defineMinorCard({
  meta: {
    id: "G074_Sapling",
    name: "Sapling",
    deck: "G",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Add 5 to the current Round and place 6 <WOOD> on the corresponding Round space. At the start of that Round, you get the <WOOD>."],
    cost: { wood: 2 },
    implemented: false,
  },
})
