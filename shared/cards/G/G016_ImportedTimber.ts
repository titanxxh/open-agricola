import { defineMinorCard } from '../card-source'

export const G016_ImportedTimber = defineMinorCard({
  meta: {
    id: "G016_ImportedTimber",
    name: "Imported Timber",
    deck: "G",
    number: 16,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately take a __Build Fences__ action, paying 1 <WOOD> less for each completed Round of the game."],
    cost: { wood: 1 },
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: false,
  },
})
