import { defineMinorCard } from '../card-source'

export const F076_Diary = defineMinorCard({
  meta: {
    id: "F076_Diary",
    name: "Diary",
    deck: "F",
    number: 76,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you play an Occupation, you get 1 <WOOD>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
