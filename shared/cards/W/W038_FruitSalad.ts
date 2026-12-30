import { defineMinorCard } from '../card-source'

export const W038_FruitSalad = defineMinorCard({
  meta: {
    id: "W038_FruitSalad",
    name: "Fruit Salad",
    deck: "W",
    number: 38,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, if you have at least 2 <FRUIT> in your supply, you can use this card to turn exactly 1 <FRUIT> into 3 <FOOD>."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
