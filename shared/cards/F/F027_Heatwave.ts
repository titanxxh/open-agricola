import { defineMinorCard } from '../card-source'

export const F027_Heatwave = defineMinorCard({
  meta: {
    id: "F027_Heatwave",
    name: "Heatwave",
    deck: "F",
    number: 27,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately build a Fireplace at no additional cost or upgrade a Fireplace to a Cooking Hearth."],
    cost: { stone: 1 },
    prerequisite: "Clay or Stone House",
    implemented: false,
  },
})
