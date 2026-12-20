import { defineMinorCard } from '../card-source'

export const G038_CustomImprovements = defineMinorCard({
  meta: {
    id: "G038_CustomImprovements",
    name: "Custom Improvements",
    deck: "G",
    number: 38,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use a __Major Improvement__ action to play a Minor Improvement, including this one (if applicable), you also get 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
