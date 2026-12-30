import { defineMinorCard } from '../card-source'

export const W029_SeasonalFruit = defineMinorCard({
  meta: {
    id: "W029_SeasonalFruit",
    name: "Seasonal Fruit",
    deck: "W",
    number: 29,
    category: "CROP_PROVIDER",
    desc: ["Add 3 and 6 to the current Round and place 1 <FRUIT> on each corresponding Round space. At the start of these Rounds, you get the <FRUIT>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
