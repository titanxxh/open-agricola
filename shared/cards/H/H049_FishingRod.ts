import { defineMinorCard } from '../card-source'

export const H049_FishingRod = defineMinorCard({
  meta: {
    id: "H049_FishingRod",
    name: "Fishing Rod",
    deck: "H",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you get 1 additional <FOOD>. From Round 8 on, you get 2 additional <FOOD> instead of 1."],
    cost: { wood: 1 },
    implemented: false,
  },
})
