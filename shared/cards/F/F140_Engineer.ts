import { defineOccupationCard } from '../card-source'

export const F140_Engineer = defineOccupationCard({
  meta: {
    id: "F140_Engineer",
    name: "Engineer",
    deck: "F",
    number: 140,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before each time you play an Improvement, you get 1 <FOOD>. If the Improvement has a printed <STONE> cost, you get 2 <FOOD> instead of 1."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
