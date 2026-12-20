import { defineOccupationCard } from '../card-source'

export const H135_Reeve = defineOccupationCard({
  meta: {
    id: "H135_Reeve",
    name: "Reeve",
    deck: "H",
    number: 135,
    category: "POINTS_PROVIDER",
    desc: ["If there are still 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with the most Occupations in play gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
