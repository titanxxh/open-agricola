import { defineMinorCard } from '../card-source'

export const W028_OddBrew = defineMinorCard({
  meta: {
    id: "W028_OddBrew",
    name: "Odd Brew",
    deck: "W",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, immediately after you Drink with a Friend, you can play the new Minor Improvement at no cost if you meet its prerequisites."],
    cost: { wood: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
