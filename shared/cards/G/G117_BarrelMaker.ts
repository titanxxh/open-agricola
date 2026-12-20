import { defineOccupationCard } from '../card-source'

export const G117_BarrelMaker = defineOccupationCard({
  meta: {
    id: "G117_BarrelMaker",
    name: "Barrel Maker",
    deck: "G",
    number: 117,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of each Harvest, if you have at least 7 <WOOD>, you get 1 <WOOD> and 2 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
