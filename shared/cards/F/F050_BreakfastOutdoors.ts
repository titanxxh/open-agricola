import { defineMinorCard } from '../card-source'

export const F050_BreakfastOutdoors = defineMinorCard({
  meta: {
    id: "F050_BreakfastOutdoors",
    name: "Breakfast Outdoors",
    deck: "F",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: ["At the start of the Feeding Phase of each Harvest, you get 1 <FOOD>."],
    altCosts: [{ vegetable: 1 }, { grain: 2 }],
    vp: 1,
    implemented: false,
  },
})
