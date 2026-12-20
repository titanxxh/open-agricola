import { defineMinorCard } from '../card-source'

export const F033_Sickle = defineMinorCard({
  meta: {
    id: "F033_Sickle",
    name: "Sickle",
    deck: "F",
    number: 33,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you score the maximum number of <SCORE> for <FIELD>, <GRAIN>, and <VEGETABLE>, you get 3 <SCORE>."],
    cost: { wood: 1 },
    extraVp: true,
    implemented: false,
  },
})
