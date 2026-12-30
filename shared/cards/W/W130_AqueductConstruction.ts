import { defineMinorCard } from '../card-source'

export const W130_AqueductConstruction = defineMinorCard({
  meta: {
    id: "W130_AqueductConstruction",
    name: "Aqueduct Construction",
    deck: "W",
    number: 130,
    category: "FARM_PLANNER",
    desc: ["Each time before you use a <STONE> accumulation space, you can pay 1 <WOOD>. If you do, immediately discard all <STONE> from that space and build that many Canals at no additional cost."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
