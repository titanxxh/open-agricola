import { defineMinorCard } from '../card-source'

export const W081_StumpPuller = defineMinorCard({
  meta: {
    id: "W081_StumpPuller",
    name: "Stump Puller",
    deck: "W",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you cut down a Fruit Tree, you get 1 additional <WOOD>."],
    cost: { food: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
