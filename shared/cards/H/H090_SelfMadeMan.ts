import { defineOccupationCard } from '../card-source'

export const H090_SelfMadeMan = defineOccupationCard({
  meta: {
    id: "H090_SelfMadeMan",
    name: "Self-Made Man",
    deck: "H",
    number: 90,
    category: "FARM_PLANNER",
    desc: ["If your House has exactly 2 Rooms, immediately renovate it at no cost and afterward take a __Plow a Field__ action."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
