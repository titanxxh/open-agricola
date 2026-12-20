import { defineMinorCard } from '../card-source'

export const F040_TripToTheLake = defineMinorCard({
  meta: {
    id: "F040_TripToTheLake",
    name: "Trip to the Lake",
    deck: "F",
    number: 40,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you get an additional 1 <FOOD> and 1 <WOOD>."],
    cost: { reed: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
