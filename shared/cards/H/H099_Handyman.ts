import { defineOccupationCard } from '../card-source'

export const H099_Handyman = defineOccupationCard({
  meta: {
    id: "H099_Handyman",
    name: "Handyman",
    deck: "H",
    number: 99,
    category: "POINTS_PROVIDER",
    desc: ["Play this card in Round 10 or before. During scoring, if you have a total of 0/1/2/3/4 <FENCE>, <STABLE>, and People left in your supply, you get 5/4/3/2/1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
