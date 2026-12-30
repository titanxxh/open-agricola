import { defineMinorCard } from '../card-source'

export const W037_HayRack = defineMinorCard({
  meta: {
    id: "W037_HayRack",
    name: "Hay Rack",
    deck: "W",
    number: 37,
    category: "CROP_PROVIDER",
    desc: ["At the start of the Field Phase of each Harvest, if you have at least 3 Animals of the same type in a Pasture with access to water, you get 1 <GRAIN>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
