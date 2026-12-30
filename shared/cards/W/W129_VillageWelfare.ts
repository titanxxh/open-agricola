import { defineMinorCard } from '../card-source'

export const W129_VillageWelfare = defineMinorCard({
  meta: {
    id: "W129_VillageWelfare",
    name: "Village Welfare",
    deck: "W",
    number: 129,
    category: "GOODS_PROVIDER",
    desc: ["At the start of Round 9, if you still live in a Wooden House with exactly 2 Rooms, you get 1 <GRAIN>, 1 <VEGETABLE>, 1 <FRUIT>, and 1 <CIDER>."],
    cost: {},
    prerequisite: "Play in Round 8 or before",
    maxRound: 8,
    requiresIrrigation: true,
    implemented: false,
  },
})
