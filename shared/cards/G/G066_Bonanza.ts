import { defineMinorCard } from '../card-source'

export const G066_Bonanza = defineMinorCard({
  meta: {
    id: "G066_Bonanza",
    name: "Bonanza",
    deck: "G",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you also get 1 <GRAIN>."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
