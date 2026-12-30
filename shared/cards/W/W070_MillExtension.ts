import { defineMinorCard } from '../card-source'

export const W070_MillExtension = defineMinorCard({
  meta: {
    id: "W070_MillExtension",
    name: "Mill Extension",
    deck: "W",
    number: 70,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you can immediately build 1 Canal at no cost. During scoring, if there is at least 1 Mill adjacent to your House, you get 3 <SCORE>."],
    cost: { stone: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
