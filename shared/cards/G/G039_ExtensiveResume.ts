import { defineMinorCard } from '../card-source'

export const G039_ExtensiveResume = defineMinorCard({
  meta: {
    id: "G039_ExtensiveResume",
    name: "Extensive Resume",
    deck: "G",
    number: 39,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1/2/3 <SCORE> for having played 5/6/7 Occupations."],
    cost: {},
    extraVp: true,
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: false,
  },
})
