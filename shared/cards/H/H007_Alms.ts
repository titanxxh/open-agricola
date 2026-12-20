import { defineMinorCard } from '../card-source'

export const H007_Alms = defineMinorCard({
  meta: {
    id: "H007_Alms",
    name: "Alms",
    deck: "H",
    number: 7,
    category: "FOOD_PROVIDER",
    desc: ["You immediately get 1 <FOOD> per completed Round."],
    cost: {},
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    passing: true,
    implemented: false,
  },
})
