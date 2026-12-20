import { defineMinorCard } from '../card-source'

export const G034_CarrotHarvest = defineMinorCard({
  meta: {
    id: "G034_CarrotHarvest",
    name: "Carrot Harvest",
    deck: "G",
    number: 34,
    category: "POINTS_PROVIDER",
    desc: ["Each time you harvest at least 2 <VEGETABLE>, you also get 1 <SCORE>."],
    cost: { stone: 1, clay: 1 },
    vp: 1,
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
