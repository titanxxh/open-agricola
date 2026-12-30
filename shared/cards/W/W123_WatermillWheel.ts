import { defineMinorCard } from '../card-source'

export const W123_WatermillWheel = defineMinorCard({
  meta: {
    id: "W123_WatermillWheel",
    name: "Watermill Wheel",
    deck: "W",
    number: 123,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, when you use a Mill action space, you can pay 2 <FOOD> to immediately get 1 Guest token."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
