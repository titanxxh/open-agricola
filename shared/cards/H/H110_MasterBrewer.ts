import { defineOccupationCard } from '../card-source'

export const H110_MasterBrewer = defineOccupationCard({
  meta: {
    id: "H110_MasterBrewer",
    name: "Master Brewer",
    deck: "H",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, you can use this card to turn either exactly 1 <WOOD> into 2 <FOOD> or exactly 1 <GRAIN> into 3 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
