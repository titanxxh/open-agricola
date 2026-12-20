import { defineOccupationCard } from '../card-source'

export const H162_StorehouseClerk = defineOccupationCard({
  meta: {
    id: "H162_StorehouseClerk",
    name: "Storehouse Clerk",
    deck: "H",
    number: 162,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Before the start of each Round, if you have at least 5 <STONE>, 5 <REED>, 6 <CLAY>, and/or 7 <WOOD> in your supply, you get 1 Building Resource of each applicable type."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
