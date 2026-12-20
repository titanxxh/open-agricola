import { defineMinorCard } from '../card-source'

export const F048_GoldenRose = defineMinorCard({
  meta: {
    id: "F048_GoldenRose",
    name: "Golden Rose",
    deck: "F",
    number: 48,
    category: "FOOD_PROVIDER",
    desc: ["From now on, you get a discount of up to 2 <FOOD> on all Occupation costs and Minor Improvements costing <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "1 planted Field",
    implemented: false,
  },
})
