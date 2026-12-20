import { defineMinorCard } from '../card-source'

export const F015_EncirclingWall = defineMinorCard({
  meta: {
    id: "F015_EncirclingWall",
    name: "Encircling Wall",
    deck: "F",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately <FENCE> 1 space on your Farmyard board without paying <WOOD> for the <FENCE>."],
    cost: { stone: 4 },
    vp: 2,
    implemented: false,
  },
})
