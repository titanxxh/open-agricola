import { defineOccupationCard } from '../card-source'

export const H106_Cook = defineOccupationCard({
  meta: {
    id: "H106_Cook",
    name: "Cook",
    deck: "H",
    number: 106,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, only two of your People require 2 <FOOD> each; each other Person only requires 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
