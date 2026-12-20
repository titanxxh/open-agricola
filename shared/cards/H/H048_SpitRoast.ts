import { defineMinorCard } from '../card-source'

export const H048_SpitRoast = defineMinorCard({
  meta: {
    id: "H048_SpitRoast",
    name: "Spit Roast",
    deck: "H",
    number: 48,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, if you turn at least 1 Animal into <FOOD>, you get 1 additional <FOOD>."],
    cost: { wood: 1 },
    implemented: false,
  },
})
