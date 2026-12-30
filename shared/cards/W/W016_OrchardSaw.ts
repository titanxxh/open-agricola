import { defineMinorCard } from '../card-source'

export const W016_OrchardSaw = defineMinorCard({
  meta: {
    id: "W016_OrchardSaw",
    name: "Orchard Saw",
    deck: "W",
    number: 16,
    category: "CROP_PROVIDER",
    desc: ["Each time you use a <WOOD> accumulation space with at least 4 <WOOD> on it, you also get 1 <FRUIT>."],
    cost: { food: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
