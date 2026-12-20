import { defineOccupationCard } from '../card-source'

export const F112_GrainSpeculator = defineOccupationCard({
  meta: {
    id: "F112_GrainSpeculator",
    name: "Grain Speculator",
    deck: "F",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["Add 1, 3, and 5 to the current Round and place 1 <GRAIN> on each corresponding Round space. At the start of these Rounds, you get the <GRAIN>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
