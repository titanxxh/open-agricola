import { defineMinorCard } from '../card-source'

export const G004_ExecutiveBoar = defineMinorCard({
  meta: {
    id: "G004_ExecutiveBoar",
    name: "Executive Boar",
    deck: "G",
    number: 4,
    category: "ACTIONS_BOOSTER",
    desc: [
      "Immediately choose two different options in any order:",
      "• 1 <VEGETABLE>",
      "• 3 <FOOD>",
      "• 4 <WOOD> <ARROW-1X> 1-6 <FENCE>",
      "• __Family Growth with Room Only__ action",
    ],
    cost: { boar: 1 },
    passing: true,
    implemented: false,
  },
})
