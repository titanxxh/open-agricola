import { defineMinorCard } from '../card-source'

export const W050_Sledgehammer = defineMinorCard({
  meta: {
    id: "W050_Sledgehammer",
    name: "Sledgehammer",
    deck: "W",
    number: 50,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time after you use the __Fruit Utilization__ action space, you can also take a __Sow__ action."],
    cost: { food: 1 },
    prerequisite: "1 Grain Field or 1 Vegetable Field",
    requiresIrrigation: true,
    implemented: false,
  },
})
