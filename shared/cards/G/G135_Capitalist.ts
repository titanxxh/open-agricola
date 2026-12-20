import { defineOccupationCard } from '../card-source'

export const G135_Capitalist = defineOccupationCard({
  meta: {
    id: "G135_Capitalist",
    name: "Capitalist",
    deck: "G",
    number: 135,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. Immediately choose a 4 <SCORE> scoring category in which all players will score double."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
