import { defineMinorCard } from '../card-source'

export const W032_DriveBelt = defineMinorCard({
  meta: {
    id: "W032_DriveBelt",
    name: "Drive Belt",
    deck: "W",
    number: 32,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use a Mill action space, you also get 1 <FOOD>."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
