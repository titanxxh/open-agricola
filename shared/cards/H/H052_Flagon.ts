import { defineMinorCard } from '../card-source'

export const H052_Flagon = defineMinorCard({
  meta: {
    id: "H052_Flagon",
    name: "Flagon",
    deck: "H",
    number: 52,
    category: "FOOD_PROVIDER",
    desc: ["Each time someone builds or upgrades a Well, you get 4 <FOOD> and each other player gets 1 <FOOD>, even retroactively but at most once."],
    cost: { clay: 1 },
    implemented: false,
  },
})
