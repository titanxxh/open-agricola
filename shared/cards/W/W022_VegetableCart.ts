import { defineMinorCard } from '../card-source'

export const W022_VegetableCart = defineMinorCard({
  meta: {
    id: "W022_VegetableCart",
    name: "Vegetable Cart",
    deck: "W",
    number: 22,
    category: "CROP_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you can harvest (up to) 2 <VEGETABLE> from each <VEGETABLE> <FIELD>."],
    cost: {},
    prerequisite: "3 Canal tokens",
    requiresIrrigation: true,
    implemented: false,
  },
})
