import { defineMinorCard } from '../card-source'

export const G052_BananaTree = defineMinorCard({
  meta: {
    id: "G052_BananaTree",
    name: "Banana Tree",
    deck: "G",
    number: 52,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 7 Round spaces. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1, clay: 1 },
    implemented: false,
  },
})
