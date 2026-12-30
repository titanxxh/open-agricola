import { defineMinorCard } from '../card-source'

export const W058_IrrigationPlan = defineMinorCard({
  meta: {
    id: "W058_IrrigationPlan",
    name: "Irrigation Plan",
    deck: "W",
    number: 58,
    category: "FARM_PLANNER",
    desc: ["Pay any number of <FOOD> and place 1 Canal on each of the next Round spaces, up to the number of <FOOD> paid. At the start of these Rounds, you can build the respective Canal at no cost."],
    cost: {},
    prerequisite: "Play in Round 7 or before",
    maxRound: 7,
    requiresIrrigation: true,
    implemented: false,
  },
})
