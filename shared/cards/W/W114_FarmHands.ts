import { defineMinorCard } from '../card-source'

export const W114_FarmHands = defineMinorCard({
  meta: {
    id: "W114_FarmHands",
    name: "Farm Hands",
    deck: "W",
    number: 114,
    category: "FARM_PLANNER",
    desc: ["You can immediately build 2/3/4 Canals for 1/2/3 <FOOD>."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
