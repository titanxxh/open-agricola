import { defineMinorCard } from '../card-source'

export const W104_TreeCare = defineMinorCard({
  meta: {
    id: "W104_TreeCare",
    name: "Tree Care",
    deck: "W",
    number: 104,
    category: "FARM_PLANNER",
    desc: ["At the start of the Field Phase of each Harvest, you can pay 1/2/3 <FOOD> to grow 1/2/3 Fruit Trees by 1 level each, unless they are fully grown."],
    cost: {},
    prerequisite: "2 Stables",
    requiresIrrigation: true,
    implemented: false,
  },
})
