import { defineMinorCard } from '../card-source'

export const W134_PavedCourtyard = defineMinorCard({
  meta: {
    id: "W134_PavedCourtyard",
    name: "Paved Courtyard",
    deck: "W",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["Each time you renovate, if you have 1/3/5 Fruit Trees in your Farmyard, you immediately get 1/2/3 <SCORE>."],
    cost: { clay: 2 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
