import { defineMinorCard } from '../card-source'

export const W094_Cornucopia = defineMinorCard({
  meta: {
    id: "W094_Cornucopia",
    name: "Cornucopia",
    deck: "W",
    number: 94,
    category: "POINTS_PROVIDER",
    desc: ["At the end of the Work Phase of each Round that ends with a Harvest, if you occupy both the __Day Laborer__ and the __Fishing__ action space, you get 1 <SCORE> and your choice of 1 <FRUIT> or 1 <GRAIN>."],
    cost: { food: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
