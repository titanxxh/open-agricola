import { defineMinorCard } from '../card-source'

export const W068_FieldHedge = defineMinorCard({
  meta: {
    id: "W068_FieldHedge",
    name: "Field Hedge",
    deck: "W",
    number: 68,
    category: "FARM_PLANNER",
    desc: ["Each time you take an unconditional __Sow__ action to plant <GRAIN> in at least 1 <FIELD>, you can also plant exactly 1 Fruit Tree at no cost."],
    cost: { food: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
