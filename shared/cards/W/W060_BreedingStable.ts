import { defineMinorCard } from '../card-source'

export const W060_BreedingStable = defineMinorCard({
  meta: {
    id: "W060_BreedingStable",
    name: "Breeding Stable",
    deck: "W",
    number: 60,
    category: "LIVESTOCK_PROVIDER",
    desc: ["In the Breeding Phase of each Harvest, if you have at least 1 <STABLE> with access to water, you can breed 1 Animal in one of those <STABLE> (even if you have only one of that Animal)."],
    cost: { wood: 1, clay: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
