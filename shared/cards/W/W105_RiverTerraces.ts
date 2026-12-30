import { defineMinorCard } from '../card-source'

export const W105_RiverTerraces = defineMinorCard({
  meta: {
    id: "W105_RiverTerraces",
    name: "River Terraces",
    deck: "W",
    number: 105,
    category: "CROP_PROVIDER",
    desc: ["Each time you plow a <FIELD> next to 3 or more Canals, you can immediately sow in it."],
    cost: { wood: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
