import { defineMinorCard } from '../card-source'

export const W126_SwineFattening = defineMinorCard({
  meta: {
    id: "W126_SwineFattening",
    name: "Swine Fattening",
    deck: "W",
    number: 126,
    category: "FOOD_PROVIDER",
    desc: ["Each time after you use the __Pig Market__ accumulation space, if you then have at least as much <FRUIT> in your supply as you have <PIG> on your Farm, you immediately get 1 <FOOD> per <PIG> that you have."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
