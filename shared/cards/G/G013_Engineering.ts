import { defineMinorCard } from '../card-source'

export const G013_Engineering = defineMinorCard({
  meta: {
    id: "G013_Engineering",
    name: "Engineering",
    deck: "G",
    number: 13,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately take a __Renovation__ action, paying 1 Building Resource of your choice less for each completed Round of the game."],
    cost: {},
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: false,
  },
})
