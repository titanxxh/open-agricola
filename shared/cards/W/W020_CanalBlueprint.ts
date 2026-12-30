import { defineMinorCard } from '../card-source'

export const W020_CanalBlueprint = defineMinorCard({
  meta: {
    id: "W020_CanalBlueprint",
    name: "Canal Blueprint",
    deck: "W",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you use the __Irrigation__ action space, you can pay 1 <FOOD> to immediately build 2 additional Canals."],
    cost: { wood: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
