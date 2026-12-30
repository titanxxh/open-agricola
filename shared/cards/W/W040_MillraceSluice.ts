import { defineMinorCard } from '../card-source'

export const W040_MillraceSluice = defineMinorCard({
  meta: {
    id: "W040_MillraceSluice",
    name: "Millrace Sluice",
    deck: "W",
    number: 40,
    category: "CROP_PROVIDER",
    desc: ["At the start of the Field Phase of each Harvest, if you have one or more Mills next to at least 3 Canals, you get exactly 1 <GRAIN>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
