import { defineOccupationCard } from '../card-source'

export const F158_ShovelWorker = defineOccupationCard({
  meta: {
    id: "F158_ShovelWorker",
    name: "Shovel Worker",
    deck: "F",
    number: 158,
    category: "FOOD_PROVIDER",
    desc: ["In the Field Phase of each Harvest, if you have 2/3/4/5 Pastures, you get 1/2/3/4 <FOOD>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
