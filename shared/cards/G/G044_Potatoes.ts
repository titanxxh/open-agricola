import { defineMinorCard } from '../card-source'

export const G044_Potatoes = defineMinorCard({
  meta: {
    id: "G044_Potatoes",
    name: "Potatoes",
    deck: "G",
    number: 44,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next 3 Round spaces. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "2 Field tiles",
    implemented: false,
  },
})
