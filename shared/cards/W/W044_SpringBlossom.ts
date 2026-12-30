import { defineMinorCard } from '../card-source'

export const W044_SpringBlossom = defineMinorCard({
  meta: {
    id: "W044_SpringBlossom",
    name: "Spring Blossom",
    deck: "W",
    number: 44,
    category: "CROP_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you get 2 <FRUIT> from each level-4 Fruit Tree (instead of 1)."],
    cost: {},
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    requiresIrrigation: true,
    implemented: false,
  },
})
