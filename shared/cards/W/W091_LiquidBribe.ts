import { defineMinorCard } from '../card-source'

export const W091_LiquidBribe = defineMinorCard({
  meta: {
    id: "W091_LiquidBribe",
    name: "Liquid Bribe",
    deck: "W",
    number: 91,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you take Building Resources of one type from an accumulation space, you can pay 1 <CIDER> to get 2 additional Building Resources of that type from the general supply."],
    cost: { food: 1 },
    prerequisite: "1 Major Improvement",
    requiresIrrigation: true,
    implemented: false,
  },
})
