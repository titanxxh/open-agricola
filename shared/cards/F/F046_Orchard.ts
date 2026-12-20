import { defineMinorCard } from '../card-source'

export const F046_Orchard = defineMinorCard({
  meta: {
    id: "F046_Orchard",
    name: "Orchard",
    deck: "F",
    number: 46,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next Round spaces, up to the number of planted <FIELD> in your Farmyard. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "1 planted Field",
    implemented: false,
  },
})
