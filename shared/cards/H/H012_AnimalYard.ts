import { defineMinorCard } from '../card-source'

export const H012_AnimalYard = defineMinorCard({
  meta: {
    id: "H012_AnimalYard",
    name: "Animal Yard",
    deck: "H",
    number: 12,
    category: "FARM_PLANNER",
    desc: ["This card can hold up to 2 Animals of the same or of different types."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
