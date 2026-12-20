import { defineMinorCard } from '../card-source'

export const G082_Foresight = defineMinorCard({
  meta: {
    id: "G082_Foresight",
    name: "Foresight",
    deck: "G",
    number: 82,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["The next Improvement you play costs 2 Building Resources of your choice less."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
