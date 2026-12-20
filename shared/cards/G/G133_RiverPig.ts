import { defineOccupationCard } from '../card-source'

export const G133_RiverPig = defineOccupationCard({
  meta: {
    id: "G133_RiverPig",
    name: "River Pig",
    deck: "G",
    number: 133,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each odd-numbered Round, place 1 <WOOD> from the general supply on the __Fishing__ accumulation space. During scoring, you can pay 3 or 5 <WOOD> to get 2 or 3 <SCORE>, respectively."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
