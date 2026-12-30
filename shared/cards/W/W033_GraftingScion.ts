import { defineMinorCard } from '../card-source'

export const W033_GraftingScion = defineMinorCard({
  meta: {
    id: "W033_GraftingScion",
    name: "Grafting Scion",
    deck: "W",
    number: 33,
    category: "FARM_PLANNER",
    desc: ["Immediately plant a level-3 Fruit Tree. (The Fruit Tree costs you nothing but you must pay the cost shown on this card.)"],
    cost: { stone: 1 },
    passing: true,
    prerequisite: "No Fruit Trees",
    requiresIrrigation: true,
    implemented: false,
  },
})
