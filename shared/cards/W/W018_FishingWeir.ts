import { defineMinorCard } from '../card-source'

export const W018_FishingWeir = defineMinorCard({
  meta: {
    id: "W018_FishingWeir",
    name: "Fishing Weir",
    deck: "W",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also build 1 Canal at no cost."],
    cost: { wood: 1 },
    vp: 1,
    requiresIrrigation: true,
    implemented: false,
  },
})
