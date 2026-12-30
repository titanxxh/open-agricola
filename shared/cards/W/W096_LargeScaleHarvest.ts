import { defineMinorCard } from '../card-source'

export const W096_LargeScaleHarvest = defineMinorCard({
  meta: {
    id: "W096_LargeScaleHarvest",
    name: "Large-Scale Harvest",
    deck: "W",
    number: 96,
    category: "POINTS_PROVIDER",
    desc: ["Immediately place 3 Usage Counters on this card. Each time you cut down at least 2 Fruit Trees at the same time, you can discard 1 of those Usage Counters to get 1 <SCORE>."],
    cost: { clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
