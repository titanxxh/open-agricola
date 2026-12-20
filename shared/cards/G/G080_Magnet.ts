import { defineMinorCard } from '../card-source'

export const G080_Magnet = defineMinorCard({
  meta: {
    id: "G080_Magnet",
    name: "Magnet",
    deck: "G",
    number: 80,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Round, if you have no <STONE> in your supply, you can take 1 <STONE> from a <STONE> accumulation space."],
    cost: { stone: 1 },
    vp: 1,
    implemented: false,
  },
})
