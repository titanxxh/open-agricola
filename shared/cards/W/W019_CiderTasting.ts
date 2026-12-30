import { defineMinorCard } from '../card-source'

export const W019_CiderTasting = defineMinorCard({
  meta: {
    id: "W019_CiderTasting",
    name: "Cider Tasting",
    deck: "W",
    number: 19,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Work Phase, you can use this card to exchange exactly 1 <CIDER> for 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "1 Fruit Tree",
    requiresIrrigation: true,
    implemented: false,
  },
})
