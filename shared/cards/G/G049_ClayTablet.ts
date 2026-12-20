import { defineMinorCard } from '../card-source'

export const G049_ClayTablet = defineMinorCard({
  meta: {
    id: "G049_ClayTablet",
    name: "Clay Tablet",
    deck: "G",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before the Preparation Phase of each Round, you can return 2 <CLAY> to the general supply to play an Occupation without paying an Occupation cost."],
    cost: { clay: 1 },
    prerequisite: "Clay House",
    implemented: false,
  },
})
