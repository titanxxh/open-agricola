import { defineMinorCard } from '../card-source'

export const W072_HopperFloor = defineMinorCard({
  meta: {
    id: "W072_HopperFloor",
    name: "Hopper Floor",
    deck: "W",
    number: 72,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, immediately place 1 Building Resource and 1 Crop of each type on this card. Each time after you use a Mill action space, you also get 1 Good of your choice from this card."],
    cost: {},
    prerequisite: "1 Stable",
    requiresIrrigation: true,
    implemented: false,
  },
})
