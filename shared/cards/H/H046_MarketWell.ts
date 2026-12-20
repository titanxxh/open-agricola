import { defineMinorCard } from '../card-source'

export const H046_MarketWell = defineMinorCard({
  meta: {
    id: "H046_MarketWell",
    name: "Market Well",
    deck: "H",
    number: 46,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 7 Round spaces, except the immediate next one. At the start of these Rounds, you get the <FOOD>."],
    cost: { stone: 3 },
    vp: 3,
    implemented: false,
  },
})
