import { defineMinorCard } from '../card-source'

export const G030_CuredMeat = defineMinorCard({
  meta: {
    id: "G030_CuredMeat",
    name: "Cured Meat",
    deck: "G",
    number: 30,
    category: "POINTS_PROVIDER",
    desc: ["For each <PIG> that you turn into <FOOD>, you can place 1 <FOOD> on this card. During scoring, you get 1 <SCORE> for each <FOOD> on this card, to a maximum of 4 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
