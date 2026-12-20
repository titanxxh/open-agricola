import { defineMinorCard } from '../card-source'

export const F003_Hammer = defineMinorCard({
  meta: {
    id: "F003_Hammer",
    name: "Hammer",
    deck: "F",
    number: 3,
    category: "FARM_PLANNER",
    desc: ["Immediately pay 1 <WOOD> to each other player that has built at least 1 <FENCE>. Afterward, you can take a __Build Fences__ action."],
    cost: {},
    passing: true,
    implemented: false,
  },
})
