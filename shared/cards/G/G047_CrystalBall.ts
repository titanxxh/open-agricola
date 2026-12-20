import { defineMinorCard } from '../card-source'

export const G047_CrystalBall = defineMinorCard({
  meta: {
    id: "G047_CrystalBall",
    name: "Crystal Ball",
    deck: "G",
    number: 47,
    category: "FOOD_PROVIDER",
    desc: ["Each time any player (including you) places a card in front of them that places Goods on future Round spaces, you get 1 <FOOD>."],
    altCosts: [{ stone: 1 }, { clay: 1 }],
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
