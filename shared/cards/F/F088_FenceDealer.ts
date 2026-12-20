import { defineOccupationCard } from '../card-source'

export const F088_FenceDealer = defineOccupationCard({
  meta: {
    id: "F088_FenceDealer",
    name: "Fence Dealer",
    deck: "F",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["When you play this card, immediately remove 3 <FENCE> in your supply from play. Each time you build <FENCE>, you can build every second <FENCE> at no cost, rounded down."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
