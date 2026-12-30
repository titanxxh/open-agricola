import { defineMinorCard } from '../card-source'

export const W059_WaterWheel = defineMinorCard({
  meta: {
    id: "W059_WaterWheel",
    name: "Water Wheel",
    deck: "W",
    number: 59,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you build the 4th Canal next to a Mill, you can use the effects of that Mill's action space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
