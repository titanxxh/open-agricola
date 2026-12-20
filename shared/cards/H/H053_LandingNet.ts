import { defineMinorCard } from '../card-source'

export const H053_LandingNet = defineMinorCard({
  meta: {
    id: "H053_LandingNet",
    name: "Landing Net",
    deck: "H",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Reed Bank__ or (with 3 or more players) __Resource Market__ action space, you get an additional 2 <FOOD> or 1 <FOOD>, respectively."],
    cost: { reed: 1 },
    implemented: false,
  },
})
