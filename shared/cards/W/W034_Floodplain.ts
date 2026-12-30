import { defineMinorCard } from '../card-source'

export const W034_Floodplain = defineMinorCard({
  meta: {
    id: "W034_Floodplain",
    name: "Floodplain",
    deck: "W",
    number: 34,
    category: "FARM_PLANNER",
    desc: ["This card is a <FIELD>. When you sow in it, also place 2 <FOOD> in it as if it were next to 2 Canals."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
