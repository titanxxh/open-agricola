import { defineMinorCard } from '../card-source'

export const W107_SpringAwakening = defineMinorCard({
  meta: {
    id: "W107_SpringAwakening",
    name: "Spring Awakening",
    deck: "W",
    number: 107,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow 1 <FIELD>. If it has access to water, you can also immediately sow in it."],
    cost: { cider: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
