import { defineMinorCard } from '../card-source'

export const G054_TideMill = defineMinorCard({
  meta: {
    id: "G054_TideMill",
    name: "Tide Mill",
    deck: "G",
    number: 54,
    category: "FOOD_PROVIDER",
    desc: ["Once per Round, you can pay 1 <GRAIN> to place 3 <FOOD> on the next Round space. At the start of that Round, you get the <FOOD>."],
    cost: { clay: 3 },
    vp: 2,
    implemented: false,
  },
})
