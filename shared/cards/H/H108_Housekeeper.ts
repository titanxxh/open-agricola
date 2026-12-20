import { defineOccupationCard } from '../card-source'

export const H108_Housekeeper = defineOccupationCard({
  meta: {
    id: "H108_Housekeeper",
    name: "Housekeeper",
    deck: "H",
    number: 108,
    category: "FOOD_PROVIDER",
    desc: ["In each Returning Home Phase, if your House has exactly 2 Rooms, you get 1 <FOOD> or, if your House has 3+ <WOOD> Rooms, you can exchange exactly 1 <GRAIN> for 3 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
