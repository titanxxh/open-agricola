import { defineMinorCard } from '../card-source'

export const G012_EelFarm = defineMinorCard({
  meta: {
    id: "G012_EelFarm",
    name: "Eel Farm",
    deck: "G",
    number: 12,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fishing__ accumulation space, mark an unused Farmyard space with an Arrow token. This becomes used, can hold max. 1 Animal, and forms a natural border for Pastures."],
    cost: { clay: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
