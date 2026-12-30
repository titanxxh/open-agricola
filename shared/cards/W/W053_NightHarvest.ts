import { defineMinorCard } from '../card-source'

export const W053_NightHarvest = defineMinorCard({
  meta: {
    id: "W053_NightHarvest",
    name: "Night Harvest",
    deck: "W",
    number: 53,
    category: "CROP_PROVIDER",
    desc: ["In the Field Phase of each Harvest, if you cut down a level-4 Fruit Tree, you get 1 additional <FRUIT>."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
