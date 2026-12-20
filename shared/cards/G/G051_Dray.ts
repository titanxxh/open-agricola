import { defineMinorCard } from '../card-source'

export const G051_Dray = defineMinorCard({
  meta: {
    id: "G051_Dray",
    name: "Dray",
    deck: "G",
    number: 51,
    category: "FOOD_PROVIDER",
    desc: ["Each time you place a Person on a Building Resource accumulation space containing only 1 Resource, you get 1 additional Building Resource of your choice and 1 <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
