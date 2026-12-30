import { defineMinorCard } from '../card-source'

export const W078_ForcingJar = defineMinorCard({
  meta: {
    id: "W078_ForcingJar",
    name: "Forcing Jar",
    deck: "W",
    number: 78,
    category: "FARM_PLANNER",
    desc: ["Place 3 Usage tokens on this card. At the start of each Work Phase, you can return 1 Usage token from this card to immediately grow a Fruit Tree by 2 levels."],
    altCosts: [{ grain: 1 }, { reed: 1 }],
    prerequisite: "2 Animal types",
    requiresIrrigation: true,
    implemented: false,
  },
})
