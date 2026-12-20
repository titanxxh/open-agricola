import { defineOccupationCard } from '../card-source'

export const G110_UniversalEducator = defineOccupationCard({
  meta: {
    id: "G110_UniversalEducator",
    name: "Universal Educator",
    deck: "G",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["Each time after you play an Occupation (including this one), you get an amount of <FOOD> equal to the number of planted <FIELD> that you have."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
