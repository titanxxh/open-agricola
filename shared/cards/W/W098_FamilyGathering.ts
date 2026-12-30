import { defineMinorCard } from '../card-source'

export const W098_FamilyGathering = defineMinorCard({
  meta: {
    id: "W098_FamilyGathering",
    name: "Family Gathering",
    deck: "W",
    number: 98,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you renovate, you can immediately pay 1 <CIDER> for every 2 Rooms of your House (rounded down) to get exactly 1 Guest token."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
    implemented: false,
  },
})
