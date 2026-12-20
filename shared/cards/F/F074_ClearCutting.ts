import { defineMinorCard } from '../card-source'

export const F074_ClearCutting = defineMinorCard({
  meta: {
    id: "F074_ClearCutting",
    name: "Clear Cutting",
    deck: "F",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you plow, you get 1 <WOOD> for each newly plowed <FIELD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
