import { defineMinorCard } from '../card-source'

export const F080_MountainCave = defineMinorCard({
  meta: {
    id: "F080_MountainCave",
    name: "Mountain Cave",
    deck: "F",
    number: 80,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each Harvest, you can use this card to exchange exactly 1 <WOOD> for 1 <STONE>."],
    cost: { food: 1 },
    vp: 1,
    implemented: false,
  },
})
