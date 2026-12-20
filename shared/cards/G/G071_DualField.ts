import { defineMinorCard } from '../card-source'

export const G071_DualField = defineMinorCard({
  meta: {
    id: "G071_DualField",
    name: "Dual Field",
    deck: "G",
    number: 71,
    category: "CROP_PROVIDER",
    desc: ["You can plant 2 different Crops on this card as though it were 2 <FIELD>, but it is considered 1 <FIELD>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
