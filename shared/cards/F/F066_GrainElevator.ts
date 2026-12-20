import { defineMinorCard } from '../card-source'

export const F066_GrainElevator = defineMinorCard({
  meta: {
    id: "F066_GrainElevator",
    name: "Grain Elevator",
    deck: "F",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each Preparation Phase, add 1 <GRAIN> from the general supply to this card, up to 1 per opponent. When you/an opponent uses __Grain Seeds__, take/discard all <GRAIN> from this card."],
    cost: { wood: 2 },
    implemented: false,
  },
})
