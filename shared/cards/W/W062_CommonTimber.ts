import { defineMinorCard } from '../card-source'

export const W062_CommonTimber = defineMinorCard({
  meta: {
    id: "W062_CommonTimber",
    name: "Common Timber",
    deck: "W",
    number: 62,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 3 <WOOD>. The player to your left can immediately build 1 Canal at no cost."],
    cost: { food: 1 },
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
