import { defineMinorCard } from '../card-source'

export const W049_KneadingBoard = defineMinorCard({
  meta: {
    id: "W049_KneadingBoard",
    name: "Kneading Board",
    deck: "W",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["At the end of the Field Phase of each Harvest, if you have at least 1 <GRAIN> and 1 <FRUIT> in your supply, you get 1 <FOOD>."],
    cost: { food: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
