import { defineOccupationCard } from '../card-source'

export const H125_Dockworker = defineOccupationCard({
  meta: {
    id: "H125_Dockworker",
    name: "Dockworker",
    deck: "H",
    number: 125,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At any time, you can exchange 3 <WOOD>, 2 <CLAY>, 2 <REED>, 2 <STONE>, or 2 <GRAIN> for your choice of 1 <GRAIN> or 1 Building Resource of your choice."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
