import { defineMinorCard } from '../card-source'

export const F014_Gimlet = defineMinorCard({
  meta: {
    id: "F014_Gimlet",
    name: "Gimlet",
    deck: "F",
    number: 14,
    category: "FARM_PLANNER",
    desc: ["You pay 1 less <WOOD>/<CLAY>/<STONE> for each Wood/Clay/Stone Room. Once per Round, when you build Stables, you pay 1 less <WOOD> each for up to 2 Stables."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    implemented: false,
  },
})
