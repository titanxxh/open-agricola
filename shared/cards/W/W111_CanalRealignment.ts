import { defineMinorCard } from '../card-source'

export const W111_CanalRealignment = defineMinorCard({
  meta: {
    id: "W111_CanalRealignment",
    name: "Canal Realignment",
    deck: "W",
    number: 111,
    category: "FARM_PLANNER",
    desc: ["Displace up to 6 Canals in your Farmyard. (Afterwards, your Canals must be connected and your Mills must have access to water.)"],
    cost: {},
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
