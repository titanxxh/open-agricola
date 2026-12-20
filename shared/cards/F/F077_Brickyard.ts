import { defineMinorCard } from '../card-source'

export const F077_Brickyard = defineMinorCard({
  meta: {
    id: "F077_Brickyard",
    name: "Brickyard",
    deck: "F",
    number: 77,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each Preparation Phase, if you have no <CLAY>, add 1 <CLAY> from the general supply to this card. If there are 4 <CLAY> on it, move the <CLAY> to your supply. You may not discard <CLAY>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
