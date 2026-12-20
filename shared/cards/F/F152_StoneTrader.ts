import { defineOccupationCard } from '../card-source'

export const F152_StoneTrader = defineOccupationCard({
  meta: {
    id: "F152_StoneTrader",
    name: "Stone Trader",
    deck: "F",
    number: 152,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you get <STONE> from an action space, you can pay 1 <FOOD> to play an Improvement with a printed <STONE> cost by paying its cost."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
