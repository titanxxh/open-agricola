import { defineOccupationCard } from '../card-source'

export const G099_StoneBaron = defineOccupationCard({
  meta: {
    id: "G099_StoneBaron",
    name: "Stone Baron",
    deck: "G",
    number: 99,
    category: "POINTS_PROVIDER",
    desc: ["If there are 6 or 9 complete Rounds left to play, you immediately get 1 or 2 <STONE>, respectively. During scoring, each player with a Stone House gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
