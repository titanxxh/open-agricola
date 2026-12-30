import { defineMinorCard } from '../card-source'

export const W073_DuckPool = defineMinorCard({
  meta: {
    id: "W073_DuckPool",
    name: "Duck Pool",
    deck: "W",
    number: 73,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 2 <SCORE> for each unused Farmyard space that is next to 4 Canals. (You still get negative <SCORE> for these unused spaces.)"],
    cost: { clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
