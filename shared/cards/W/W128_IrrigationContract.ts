import { defineMinorCard } from '../card-source'

export const W128_IrrigationContract = defineMinorCard({
  meta: {
    id: "W128_IrrigationContract",
    name: "Irrigation Contract",
    deck: "W",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Major Improvement__ action space to play a Minor Improvement, you immediately get 1 <FOOD> and you can also build 1 Canal at no cost."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "1 Major Improvement",
    requiresIrrigation: true,
    implemented: false,
  },
})
