import { defineMinorCard } from '../card-source'

export const H082_WorkOnDemand = defineMinorCard({
  meta: {
    id: "H082_WorkOnDemand",
    name: "Work on Demand",
    deck: "H",
    number: 82,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately place up to 1 Building Resource from your supply on each Harvest symbol on the game board. At the start of these Harvests, you get 2 Resources of that type."],
    cost: {},
    implemented: false,
  },
})
