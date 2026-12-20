import { defineMinorCard } from '../card-source'

export const G045_OvergrownPond = defineMinorCard({
  meta: {
    id: "G045_OvergrownPond",
    name: "Overgrown Pond",
    deck: "G",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Alternate placing 1 <WOOD> and 1 <FOOD> on the next 4 Round spaces, starting with the Good of your choice. At the start of these Rounds, you get the Good."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
