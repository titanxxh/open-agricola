import { defineMinorCard } from '../card-source'

export const F036_Birdcage = defineMinorCard({
  meta: {
    id: "F036_Birdcage",
    name: "Birdcage",
    deck: "F",
    number: 36,
    category: "POINTS_PROVIDER",
    desc: ["Each Harvest, you can move 1 <FOOD> from your supply to this card. During scoring, you get 1 <SCORE> for each <FOOD> on this card. You may not keep any Animals in your House."],
    cost: { wood: 2 },
    extraVp: true,
    implemented: false,
  },
})
