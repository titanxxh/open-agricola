import { defineMinorCard } from '../card-source'

export const F001_ChangingPlans = defineMinorCard({
  meta: {
    id: "F001_ChangingPlans",
    name: "Changing Plans",
    deck: "F",
    number: 1,
    category: "FARM_PLANNER",
    desc: ["Immediately return 1 or 2 <STABLE> from your Farmyard board to your supply and, afterward, plow 1 or 2 <FIELD>, respectively."],
    cost: {},
    prerequisite: "1 Stable",
    passing: true,
    implemented: false,
  },
})
