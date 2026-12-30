import { defineMinorCard } from '../card-source'

export const W039_MillwrightsTools = defineMinorCard({
  meta: {
    id: "W039_MillwrightsTools",
    name: "Millwright's Tools",
    deck: "W",
    number: 39,
    category: "ACTIONS_BOOSTER",
    desc: ["From now on, you get the Mill bonus even when using one of your own Mill action spaces."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
