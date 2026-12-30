import { defineMinorCard } from '../card-source'

export const W076_ConveyorChute = defineMinorCard({
  meta: {
    id: "W076_ConveyorChute",
    name: "Conveyor Chute",
    deck: "W",
    number: 76,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, after you use a Mill action space, you can immediately place another Person on an unoccupied accumulation space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
