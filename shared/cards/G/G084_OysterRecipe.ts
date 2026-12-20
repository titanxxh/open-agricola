import { defineMinorCard } from '../card-source'

export const G084_OysterRecipe = defineMinorCard({
  meta: {
    id: "G084_OysterRecipe",
    name: "Oyster Recipe",
    deck: "G",
    number: 84,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also breed one type of Animal on your Farm."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
