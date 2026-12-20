import { defineMinorCard } from '../card-source'

export const H023_HouseBoat = defineMinorCard({
  meta: {
    id: "H023_HouseBoat",
    name: "House Boat",
    deck: "H",
    number: 23,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 2 <WOOD> on this card. On your Turn, you can return 1 <WOOD> from this card to place a Person from your supply on the unoccupied __Fishing__ accumulation space."],
    cost: { wood: 2 },
    vp: 1,
    implemented: false,
  },
})
