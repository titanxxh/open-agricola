import { defineMinorCard } from '../card-source'

export const G037_FleeceFactory = defineMinorCard({
  meta: {
    id: "G037_FleeceFactory",
    name: "Fleece Factory",
    deck: "G",
    number: 37,
    category: "POINTS_PROVIDER",
    desc: ["Each time you breed <SHEEP>, you also get 1 <SCORE>."],
    cost: { wood: 2, stone: 2 },
    vp: 1,
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
