import { defineMinorCard } from '../card-source'

export const H006_HelpfulNeighbors = defineMinorCard({
  meta: {
    id: "H006_HelpfulNeighbors",
    name: "Helpful Neighbors",
    deck: "H",
    number: 6,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get your choice of 1 <STONE> or 1 <REED>."],
    altCosts: [{ wood: 1 }, { clay: 1 }],
    passing: true,
    implemented: false,
  },
})
