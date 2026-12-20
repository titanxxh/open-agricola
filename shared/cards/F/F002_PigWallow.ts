import { defineMinorCard } from '../card-source'

export const F002_PigWallow = defineMinorCard({
  meta: {
    id: "F002_PigWallow",
    name: "Pig Wallow",
    deck: "F",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately return 1 empty <FIELD> to the general supply and, afterward, <FENCE> 1 Farmyard space without paying <WOOD> for the <FENCE>."],
    cost: {},
    prerequisite: "1 empty Field",
    passing: true,
    implemented: false,
  },
})
