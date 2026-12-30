import { defineMinorCard } from '../card-source'

export const W075_PruningShears = defineMinorCard({
  meta: {
    id: "W075_PruningShears",
    name: "Pruning Shears",
    deck: "W",
    number: 75,
    category: "FARM_PLANNER",
    desc: ["At the end of each Harvest, you can cut down exactly 1 Fruit Tree. If you do, you can pay 1 <WOOD> to immediately plant a new Fruit Tree in the same Farmyard space."],
    cost: { wood: 1, food: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
