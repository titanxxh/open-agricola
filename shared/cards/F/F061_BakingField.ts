import { defineMinorCard } from '../card-source'

export const F061_BakingField = defineMinorCard({
  meta: {
    id: "F061_BakingField",
    name: "Baking Field",
    deck: "F",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: ["This card is a <FIELD> that can only grow <GRAIN>. Each time you harvest <GRAIN> from it, you must immediately bake it or return the <GRAIN> to the general supply."],
    cost: {},
    prerequisite: "2 Occupations and 1 <BAKE>-Improvement",
    implemented: false,
  },
})
