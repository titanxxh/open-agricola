import { defineMinorCard } from '../card-source'

export const G076_MangroveTree = defineMinorCard({
  meta: {
    id: "G076_MangroveTree",
    name: "Mangrove Tree",
    deck: "G",
    number: 76,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you place a Person on the __Reed Bank__ or __Fishing__ accumulation space, you also get 1 <WOOD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
