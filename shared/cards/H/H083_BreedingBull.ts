import { defineMinorCard } from '../card-source'

export const H083_BreedingBull = defineMinorCard({
  meta: {
    id: "H083_BreedingBull",
    name: "Breeding Bull",
    deck: "H",
    number: 83,
    category: "LIVESTOCK_PROVIDER",
    desc: ["At the end of the Breeding Phase of each Harvest, each player with exactly 1 <CATTLE> can pay you 1 <FOOD> to get a second <CATTLE>. (You do not need to pay if you use this.)"],
    cost: { food: 2 },
    vp: 2,
    prerequisite: "No Cattle on any Farm",
    implemented: false,
  },
})
