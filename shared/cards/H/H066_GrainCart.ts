import { defineMinorCard } from '../card-source'

export const H066_GrainCart = defineMinorCard({
  meta: {
    id: "H066_GrainCart",
    name: "Grain Cart",
    deck: "H",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each time you use the __Grain Seeds__ action space, you get 2 additional <GRAIN>."],
    cost: { wood: 2 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
