import { defineOccupationCard } from '../card-source'

export const F109_BreadCarrier = defineOccupationCard({
  meta: {
    id: "F109_BreadCarrier",
    name: "Bread Carrier",
    deck: "F",
    number: 109,
    category: "FOOD_PROVIDER",
    desc: ["Once this game, when any player has built an Oven, place 1 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
