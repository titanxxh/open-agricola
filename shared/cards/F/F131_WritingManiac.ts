import { defineOccupationCard } from '../card-source'

export const F131_WritingManiac = defineOccupationCard({
  meta: {
    id: "F131_WritingManiac",
    name: "Writing Maniac",
    deck: "F",
    number: 131,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 1 Occupation from hand, face down, on each space for Rounds 5, 7, 9, and 11. At the start of these Rounds, play it for 2 <FOOD> or return it to your hand."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
