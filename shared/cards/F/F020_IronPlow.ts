import { defineMinorCard } from '../card-source'

export const F020_IronPlow = defineMinorCard({
  meta: {
    id: "F020_IronPlow",
    name: "Iron Plow",
    deck: "F",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you use the __Farmland__ action space, you can plow 2 <FIELD> instead of 1 and take a __Sow__ action afterward."],
    cost: { stone: 1, wood: 1 },
    implemented: false,
  },
})
