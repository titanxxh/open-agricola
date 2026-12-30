import { defineMinorCard } from '../card-source'

export const W063_OrchardFence = defineMinorCard({
  meta: {
    id: "W063_OrchardFence",
    name: "Orchard Fence",
    deck: "W",
    number: 63,
    category: "CROP_PROVIDER",
    desc: ["Each time you build a Pasture adjacent to one or more Fruit Trees, you immediately get exactly 1 <FRUIT>."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
