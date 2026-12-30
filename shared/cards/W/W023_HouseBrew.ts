import { defineMinorCard } from '../card-source'

export const W023_HouseBrew = defineMinorCard({
  meta: {
    id: "W023_HouseBrew",
    name: "House Brew",
    deck: "W",
    number: 23,
    category: "GOODS_PROVIDER",
    desc: ["Once per Round, when you use the __Day Laborer__ action space, you also get 1 <CIDER>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
