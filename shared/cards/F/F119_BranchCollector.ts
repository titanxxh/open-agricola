import { defineOccupationCard } from '../card-source'

export const F119_BranchCollector = defineOccupationCard({
  meta: {
    id: "F119_BranchCollector",
    name: "Branch Collector",
    deck: "F",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately before each time you spend <CLAY> or <STONE> for a Room, renovation, or Improvement, you get 1 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
