import { defineMinorCard } from '../card-source'

export const F031_Corral = defineMinorCard({
  meta: {
    id: "F031_Corral",
    name: "Corral",
    deck: "F",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: ["You can keep up to 2 Animals of the same type in each empty <FIELD> orthogonally adjacent to your House. During scoring, you get 1 <SCORE> for each such <FIELD> holding Animals."],
    cost: { wood: 3 },
    extraVp: true,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
