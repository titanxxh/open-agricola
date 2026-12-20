import { defineMinorCard } from '../card-source'

export const H009_SheepBreeding = defineMinorCard({
  meta: {
    id: "H009_SheepBreeding",
    name: "Sheep Breeding",
    deck: "H",
    number: 9,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <SHEEP>."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    passing: true,
    implemented: false,
  },
})
