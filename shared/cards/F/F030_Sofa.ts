import { defineMinorCard } from '../card-source'

export const F030_Sofa = defineMinorCard({
  meta: {
    id: "F030_Sofa",
    name: "Sofa",
    deck: "F",
    number: 30,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if your House then has at most 2 or 3 Rooms, you get 4 or 2 <SCORE>, respectively."],
    cost: { reed: 1 },
    extraVp: true,
    implemented: false,
  },
})
