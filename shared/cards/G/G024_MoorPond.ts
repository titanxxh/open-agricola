import { defineMinorCard } from '../card-source'

export const G024_MoorPond = defineMinorCard({
  meta: {
    id: "G024_MoorPond",
    name: "Moor Pond",
    deck: "G",
    number: 24,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, you can immediately plow 1 <FIELD> and immediately take a __Sow__ action for that <FIELD> only."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
