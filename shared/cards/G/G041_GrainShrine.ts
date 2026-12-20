import { defineMinorCard } from '../card-source'

export const G041_GrainShrine = defineMinorCard({
  meta: {
    id: "G041_GrainShrine",
    name: "Grain Shrine",
    deck: "G",
    number: 41,
    category: "GOODS_PROVIDER",
    desc: ["At the end of Rounds 8 and 10, you get 1 <SHEEP> for each <GRAIN> <FIELD> that you have, and you can exchange up to 3 <GRAIN> in your supply for 2 <WOOD> each."],
    cost: { wood: 1, clay: 1, stone: 1 },
    vp: 2,
    implemented: false,
  },
})
