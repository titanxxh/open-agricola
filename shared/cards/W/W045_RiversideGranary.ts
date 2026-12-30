import { defineMinorCard } from '../card-source'

export const W045_RiversideGranary = defineMinorCard({
  meta: {
    id: "W045_RiversideGranary",
    name: "Riverside Granary",
    deck: "W",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next Round spaces, up to the number of Canal tokens in your Farmyard. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
