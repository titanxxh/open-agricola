import { defineMinorCard } from '../card-source'

export const W116_PlumOrchard = defineMinorCard({
  meta: {
    id: "W116_PlumOrchard",
    name: "Plum Orchard",
    deck: "W",
    number: 116,
    category: "FARM_PLANNER",
    desc: ["From now on, your Fruit Trees only grow to level 3. For card effects and the Harvest, your level-3 Fruit Trees are considered to be level 4."],
    cost: { food: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
