import { defineMinorCard } from '../card-source'

export const F010_Grotto = defineMinorCard({
  meta: {
    id: "F010_Grotto",
    name: "Grotto",
    deck: "F",
    number: 10,
    category: "FARM_PLANNER",
    desc: ["Place 3 <CLAY> and 2 <STONE> from the general supply on this card. Each Returning Home Phase, you can buy one of these for 2 <FOOD>. Once empty, this card provides Room for 1 Person."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
