import { defineMinorCard } from '../card-source'

export const F039_Cookies = defineMinorCard({
  meta: {
    id: "F039_Cookies",
    name: "Cookies",
    deck: "F",
    number: 39,
    category: "POINTS_PROVIDER",
    desc: ["For each <GRAIN> that you bake, you can place 1 <FOOD> from your supply in a Room without <FOOD>, irretrievably. During scoring, you get 1 <SCORE> for each such <FOOD>."],
    cost: {},
    extraVp: true,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
