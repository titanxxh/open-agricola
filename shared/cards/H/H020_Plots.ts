import { defineMinorCard } from '../card-source'

export const H020_Plots = defineMinorCard({
  meta: {
    id: "H020_Plots",
    name: "Plots",
    deck: "H",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow up to 2 <FIELD>, one after another. These must be orthogonally adjacent to both your House and an existing <FIELD> tile."],
    cost: { wood: 1, vegetable: 1 },
    vp: 1,
    prerequisite: "1 Field tile",
    implemented: false,
  },
})
