import { defineOccupationCard } from '../card-source'

export const H098_Chief = defineOccupationCard({
  meta: {
    id: "H098_Chief",
    name: "Chief",
    deck: "H",
    number: 98,
    category: "POINTS_PROVIDER",
    desc: ["Immediately pay 2 <FOOD>. During scoring, you get 1 <SCORE> for each <STONE> Room that you have. You can only use one card to get <SCORE> for your Stone House."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
