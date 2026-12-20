import { defineMinorCard } from '../card-source'

export const F032_Hayloft = defineMinorCard({
  meta: {
    id: "F032_Hayloft",
    name: "Hayloft",
    deck: "F",
    number: 32,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have 3 or 4 <STABLE>, you get 1 or 2 <SCORE>, respectively."],
    cost: { wood: 1 },
    extraVp: true,
    implemented: false,
  },
})
