import { defineMinorCard } from '../card-source'

export const W083_GuestCot = defineMinorCard({
  meta: {
    id: "W083_GuestCot",
    name: "Guest Cot",
    deck: "W",
    number: 83,
    category: "ACTIONS_BOOSTER",
    desc: ["You immediately get a Guest token and 2 <FOOD>."],
    cost: { cider: 1 },
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
