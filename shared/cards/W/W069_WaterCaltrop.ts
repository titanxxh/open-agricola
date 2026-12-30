import { defineMinorCard } from '../card-source'

export const W069_WaterCaltrop = defineMinorCard({
  meta: {
    id: "W069_WaterCaltrop",
    name: "Water Caltrop",
    deck: "W",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["Each time you take at least 3 <FOOD> from the __Fishing__ accumulation space, you also get 1 <FRUIT>."],
    cost: { food: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
