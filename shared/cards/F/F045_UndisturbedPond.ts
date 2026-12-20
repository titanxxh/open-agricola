import { defineMinorCard } from '../card-source'

export const F045_UndisturbedPond = defineMinorCard({
  meta: {
    id: "F045_UndisturbedPond",
    name: "Undisturbed Pond",
    deck: "F",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next Round spaces, up to the number of completed Rounds. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: false,
  },
})
