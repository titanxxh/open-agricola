import { defineOccupationCard } from '../card-source'

export const H101_ChurchWarden = defineOccupationCard({
  meta: {
    id: "H101_ChurchWarden",
    name: "Church Warden",
    deck: "H",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["If there are still 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player who placed 5 People in Round 14 gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
