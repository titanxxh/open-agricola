import { defineMinorCard } from '../card-source'

export const G059_FoodBank = defineMinorCard({
  meta: {
    id: "G059_FoodBank",
    name: "Food Bank",
    deck: "G",
    number: 59,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <STABLE> from your supply on an action space of your choice, irretrievably. Each time another player uses that action space, you get 1 <FOOD> from the general supply."],
    cost: { wood: 2 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
