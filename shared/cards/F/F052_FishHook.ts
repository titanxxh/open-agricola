import { defineMinorCard } from '../card-source'

export const F052_FishHook = defineMinorCard({
  meta: {
    id: "F052_FishHook",
    name: "Fish Hook",
    deck: "F",
    number: 52,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before each time you use an action space orthogonally adjacent to the __Fishing__ accumulation space, you can take 1 <FOOD> from __Fishing__, if there is any."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
