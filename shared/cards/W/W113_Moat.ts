import { defineMinorCard } from '../card-source'

export const W113_Moat = defineMinorCard({
  meta: {
    id: "W113_Moat",
    name: "Moat",
    deck: "W",
    number: 113,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <STONE> Room next to a Canal token. You can only use one card to get <SCORE> for your Stone House."],
    cost: { wood: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
