import { defineMinorCard } from '../card-source'

export const W085_FreshProduceStall = defineMinorCard({
  meta: {
    id: "W085_FreshProduceStall",
    name: "Fresh Produce Stall",
    deck: "W",
    number: 85,
    category: "CROP_PROVIDER",
    desc: ["At the start of each Work Phase, you can use this card to exchange exactly 1 Good as follows:", "<GRAIN> <ARROW-1X> <VEGETABLE>/<FRUIT>", "<FRUIT> <ARROW-1X> <GRAIN>/<VEGETABLE>"],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
