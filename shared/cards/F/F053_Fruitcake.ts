import { defineMinorCard } from '../card-source'

export const F053_Fruitcake = defineMinorCard({
  meta: {
    id: "F053_Fruitcake",
    name: "Fruitcake",
    deck: "F",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of the next Harvest, your People require 1 <FOOD> less each, including Newborns."],
    cost: { grain: 1 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
