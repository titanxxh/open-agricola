import { defineMinorCard } from '../card-source'

export const W097_HardwoodTrade = defineMinorCard({
  meta: {
    id: "W097_HardwoodTrade",
    name: "Hardwood Trade",
    deck: "W",
    number: 97,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you cut down a level-4 Fruit Tree, you can immediately exchange all of the <WOOD> from the Fruit Tree for 2 different Building Resources of your choice."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
    implemented: false,
  },
})
