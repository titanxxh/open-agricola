import { defineMinorCard } from '../card-source'

export const W095_BuildersRation = defineMinorCard({
  meta: {
    id: "W095_BuildersRation",
    name: "Builder's Ration",
    deck: "W",
    number: 95,
    category: "GOODS_PROVIDER",
    desc: ["Immediately after each time you build a Major Improvement, you get 1 <CIDER>."],
    cost: { reed: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
