import { defineMinorCard } from '../card-source'

export const F034_GoldMedal = defineMinorCard({
  meta: {
    id: "F034_GoldMedal",
    name: "Gold Medal",
    deck: "F",
    number: 34,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, choose any scoring category where the maximum is 4 <SCORE>. During scoring, each player with the most <SCORE> in that category gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "Play in Round 7 or before",
    implemented: false,
  },
})
