import { defineMinorCard } from '../card-source'

export const G022_ForeignLabor = defineMinorCard({
  meta: {
    id: "G022_ForeignLabor",
    name: "Foreign Labor",
    deck: "G",
    number: 22,
    category: "ACTIONS_BOOSTER",
    desc: ["Place up to 1 Person from your supply on each of the next 3 even-numbered Round spaces. In these Rounds, you can place the Person."],
    cost: { food: 2 },
    prerequisite: "Stone House",
    implemented: false,
  },
})
