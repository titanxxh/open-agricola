import { defineMinorCard } from '../card-source'

export const W120_WaterMeadows = defineMinorCard({
  meta: {
    id: "W120_WaterMeadows",
    name: "Water Meadows",
    deck: "W",
    number: 120,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <FIELD> tile that is next to 3 or 4 Canals, to a maximum of 3 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "2 Field tiles",
    requiresIrrigation: true,
    implemented: false,
  },
})
