import { defineMinorCard } from '../card-source'

export const F013_FlatHill = defineMinorCard({
  meta: {
    id: "F013_FlatHill",
    name: "Flat Hill",
    deck: "F",
    number: 13,
    category: "FARM_PLANNER",
    desc: ["When you play this card, immediately renovate from <WOOD> to <CLAY> at no cost."],
    cost: {},
    prerequisite: "4 planted Fields",
    implemented: false,
  },
})
