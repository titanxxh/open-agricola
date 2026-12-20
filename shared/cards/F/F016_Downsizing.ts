import { defineMinorCard } from '../card-source'

export const F016_Downsizing = defineMinorCard({
  meta: {
    id: "F016_Downsizing",
    name: "Downsizing",
    deck: "F",
    number: 16,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you build at least 1 <FENCE>, you can return 1 <WOOD> Room from your Farmyard board to your supply and build up to 7 <FENCE> at no cost."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
