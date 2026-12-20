import { defineMinorCard } from '../card-source'

export const F004_ExtraEffort = defineMinorCard({
  meta: {
    id: "F004_ExtraEffort",
    name: "Extra Effort",
    deck: "F",
    number: 4,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately build a Major Improvement by paying its cost."],
    cost: { food: 1 },
    passing: true,
    implemented: false,
  },
})
