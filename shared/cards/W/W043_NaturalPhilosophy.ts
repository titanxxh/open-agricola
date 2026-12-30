import { defineMinorCard } from '../card-source'

export const W043_NaturalPhilosophy = defineMinorCard({
  meta: {
    id: "W043_NaturalPhilosophy",
    name: "Natural Philosophy",
    deck: "W",
    number: 43,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fruit Utilization__ action space, you can pay 1 <FOOD> (instead of 1 <FRUIT>) for exactly 1 of the newly planted Fruit Trees."],
    cost: { stone: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
