import { defineMinorCard } from '../card-source'

export const W077_AnchoringPegs = defineMinorCard({
  meta: {
    id: "W077_AnchoringPegs",
    name: "Anchoring Pegs",
    deck: "W",
    number: 77,
    category: "FARM_PLANNER",
    desc: ["When you play this card, if you have exactly 3/4/5 unused Farmyard spaces, you can immediately build 3/2/1 Canals at no cost."],
    cost: {},
    prerequisite: "4 Improvements",
    improvementPrerequisites: { min: 4 },
    requiresIrrigation: true,
    implemented: false,
  },
})
