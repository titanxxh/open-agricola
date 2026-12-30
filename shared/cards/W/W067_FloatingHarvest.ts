import { defineMinorCard } from '../card-source'

export const W067_FloatingHarvest = defineMinorCard({
  meta: {
    id: "W067_FloatingHarvest",
    name: "Floating Harvest",
    deck: "W",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["Once per Round, when you build a Canal next to a Fruit Tree, you immediately get 1 <FRUIT>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
