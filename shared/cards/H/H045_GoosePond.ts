import { defineMinorCard } from '../card-source'

export const H045_GoosePond = defineMinorCard({
  meta: {
    id: "H045_GoosePond",
    name: "Goose Pond",
    deck: "H",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 3 Round spaces. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
