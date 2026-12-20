import { defineMinorCard } from '../card-source'

export const H057_LoveLetters = defineMinorCard({
  meta: {
    id: "H057_LoveLetters",
    name: "Love Letters",
    deck: "H",
    number: 57,
    category: "FOOD_PROVIDER",
    desc: ["If you take a __Family Growth__ action next Round, the Round after next or the Round after that, you get 2, 3 or 5 <FOOD>, respectively."],
    cost: {},
    prerequisite: "2 Improvements",
    improvementPrerequisites: { min: 2 },
    implemented: false,
  },
})
