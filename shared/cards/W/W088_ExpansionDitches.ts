import { defineMinorCard } from '../card-source'

export const W088_ExpansionDitches = defineMinorCard({
  meta: {
    id: "W088_ExpansionDitches",
    name: "Expansion Ditches",
    deck: "W",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Grain/Vegetable Seeds__ action space, you can pay 1 <FOOD>/2 <FOOD> to build 1 Canal per <FOOD> paid at no additional cost."],
    cost: { food: 1 },
    prerequisite: "2 Field tiles",
    requiresIrrigation: true,
    implemented: false,
  },
})
