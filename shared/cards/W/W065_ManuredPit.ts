import { defineMinorCard } from '../card-source'

export const W065_ManuredPit = defineMinorCard({
  meta: {
    id: "W065_ManuredPit",
    name: "Manured Pit",
    deck: "W",
    number: 65,
    category: "FARM_PLANNER",
    desc: ["Each time you plant a Fruit Tree on the __Fruit Utilization__ action space, you can pay 1 <FOOD> to immediately grow that Fruit Tree to level 2."],
    cost: { clay: 3, stone: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
