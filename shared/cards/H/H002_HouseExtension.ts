import { defineMinorCard } from '../card-source'

export const H002_HouseExtension = defineMinorCard({
  meta: {
    id: "H002_HouseExtension",
    name: "House Extension",
    deck: "H",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately exchange a <FIELD> that is adjacent to your House for a free <STONE> Room, losing the Goods in that <FIELD>, if any."],
    cost: { stone: 1 },
    prerequisite: "Stone House",
    passing: true,
    implemented: false,
  },
})
