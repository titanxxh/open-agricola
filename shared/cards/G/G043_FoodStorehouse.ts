import { defineMinorCard } from '../card-source'

export const G043_FoodStorehouse = defineMinorCard({
  meta: {
    id: "G043_FoodStorehouse",
    name: "Food Storehouse",
    deck: "G",
    number: 43,
    category: "FOOD_PROVIDER",
    desc: ["Place 2 <FOOD> on each of the remaining spaces for Rounds 8, 10, 12, and 14. At the start of these Rounds, you get the <FOOD>."],
    altCosts: [{ wood: 3 }, { clay: 3 }],
    vp: 1,
    implemented: false,
  },
})
