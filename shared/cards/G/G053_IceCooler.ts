import { defineMinorCard } from '../card-source'

export const G053_IceCooler = defineMinorCard({
  meta: {
    id: "G053_IceCooler",
    name: "Ice Cooler",
    deck: "G",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 3 <FOOD>. The next player to renovate to <STONE> that has not yet done so gets 2 <SCORE>."],
    cost: { clay: 1 },
    extraVp: true,
    prerequisite: "Wooden House",
    implemented: false,
  },
})
