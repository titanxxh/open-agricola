import { defineMinorCard } from '../card-source'

export const H058_Poorhouse = defineMinorCard({
  meta: {
    id: "H058_Poorhouse",
    name: "Poorhouse",
    deck: "H",
    number: 58,
    category: "FOOD_PROVIDER",
    desc: ["At the start of each Round, randomly choose 1 player among the players with the least <FOOD> to get 1 <FOOD>. If you are among those players, then you get the <FOOD>."],
    cost: { wood: 1, clay: 1 },
    vp: 2,
    prerequisite: "At most 1 Occupation",
    occupationPrerequisites: { max: 1 },
    implemented: false,
  },
})
