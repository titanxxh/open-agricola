import { defineOccupationCard } from '../card-source'

export const H120_Brickmaker = defineOccupationCard({
  meta: {
    id: "H120_Brickmaker",
    name: "Brickmaker",
    deck: "H",
    number: 120,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Turn in which you paid at least 2/4/5 <CLAY> for one Item, you get 1/2/3 <CLAY> back."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
