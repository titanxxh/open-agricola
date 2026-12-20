import { defineMinorCard } from '../card-source'

export const G055_Aquavit = defineMinorCard({
  meta: {
    id: "G055_Aquavit",
    name: "Aquavit",
    deck: "G",
    number: 55,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 4 <FOOD> and 1 Begging token. At any time, you can pay 3 <FOOD> to return that Begging token."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
