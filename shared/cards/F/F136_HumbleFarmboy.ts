import { defineOccupationCard } from '../card-source'

export const F136_HumbleFarmboy = defineOccupationCard({
  meta: {
    id: "F136_HumbleFarmboy",
    name: "Humble Farmboy",
    deck: "F",
    number: 136,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with the fewest cards in front of them gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
