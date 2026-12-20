import { defineOccupationCard } from '../card-source'

export const F117_WoodGatherers = defineOccupationCard({
  meta: {
    id: "F117_WoodGatherers",
    name: "Wood Gatherers",
    deck: "F",
    number: 117,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Work Phase in which you spend 4 or more <WOOD> on Improvements, Rooms, <STABLE>, and/or <FENCE>, you get 2 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
