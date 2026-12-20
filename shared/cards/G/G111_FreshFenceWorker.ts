import { defineOccupationCard } from '../card-source'

export const G111_FreshFenceWorker = defineOccupationCard({
  meta: {
    id: "G111_FreshFenceWorker",
    name: "Fresh Fence Worker",
    deck: "G",
    number: 111,
    category: "FOOD_PROVIDER",
    desc: ["At the start of each Round, if you have exactly 1/3/4/5 empty Pastures on your Farmyard board, you get 1 <FOOD>/<SHEEP>/<GRAIN>/Animal of your choice."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
