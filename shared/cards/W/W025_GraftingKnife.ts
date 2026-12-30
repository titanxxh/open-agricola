import { defineMinorCard } from '../card-source'

export const W025_GraftingKnife = defineMinorCard({
  meta: {
    id: "W025_GraftingKnife",
    name: "Grafting Knife",
    deck: "W",
    number: 25,
    category: "FARM_PLANNER",
    desc: ["Once per Round, when you cut down a level-4 Fruit Tree, you can pay 1 <FRUIT> to immediately plant a new level-1 Fruit Tree in the same Farmyard space."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
