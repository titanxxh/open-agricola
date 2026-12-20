import { defineMinorCard } from '../card-source'

export const F028_EveningPrayer = defineMinorCard({
  meta: {
    id: "F028_EveningPrayer",
    name: "Evening Prayer",
    deck: "F",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["If you have exactly 1 or at least 2 <FIELD>, you can immediately play 1 or 2 Occupations, respectively, for an Occupation cost of 1 <FOOD> per Occupation."],
    cost: {},
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: false,
  },
})
