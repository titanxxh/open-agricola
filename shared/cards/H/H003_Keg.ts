import { defineMinorCard } from '../card-source'

export const H003_Keg = defineMinorCard({
  meta: {
    id: "H003_Keg",
    name: "Keg",
    deck: "H",
    number: 3,
    category: "ACTIONS_BOOSTER",
    desc: ["Once this Round, you can place a Person from your supply."],
    cost: { wood: 1 },
    passing: true,
    implemented: false,
  },
})
