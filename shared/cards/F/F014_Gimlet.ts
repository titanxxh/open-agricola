import { defineMinorCard } from '../card-source'

export const F014_Gimlet = defineMinorCard({
  meta: {
    id: "F014_Gimlet",
    name: "Gimlet",
    deck: "F",
    number: 14,
    category: "FARM_PLANNER",
    desc: ["You pay 1 less <WOOD>/<CLAY>/<STONE> for each <WOOD>/<CLAY>/<STONE> Room. Once per Round, when you build <STABLE>, you pay 1 less <WOOD> each for up to 2 <STABLE>."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    implemented: false,
  },
})
