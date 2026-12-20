import { defineMinorCard } from '../card-source'

export const H013_BuildersTrowel = defineMinorCard({
  meta: {
    id: "H013_BuildersTrowel",
    name: "Builder's Trowel",
    deck: "H",
    number: 13,
    category: "FARM_PLANNER",
    desc: ["At any time, you can renovate your Wooden House to <CLAY> without placing a Person. If you do, you must pay the renovation cost."],
    cost: { wood: 1 },
    implemented: false,
  },
})
