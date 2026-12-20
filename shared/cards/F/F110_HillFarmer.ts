import { defineOccupationCard } from '../card-source'

export const F110_HillFarmer = defineOccupationCard({
  meta: {
    id: "F110_HillFarmer",
    name: "Hill Farmer",
    deck: "F",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["Each time you build 1 or more <FENCE> or plow 1 or more <FIELD>, you get 2 <FOOD> if you have exactly 2 Rooms and 1 <FOOD> if you have exactly 3 Rooms."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
