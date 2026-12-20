import { defineMinorCard } from '../card-source'

export const H030_Mansion = defineMinorCard({
  meta: {
    id: "H030_Mansion",
    name: "Mansion",
    deck: "H",
    number: 30,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 2 <SCORE> for each <STONE> Room that you have. You can only use one card to get <SCORE> for your Stone House."],
    cost: { wood: 3, clay: 3, stone: 3, reed: 2 },
    extraVp: true,
    implemented: false,
  },
})
