import { defineMinorCard } from '../card-source'

export const W030_WaterYoke = defineMinorCard({
  meta: {
    id: "W030_WaterYoke",
    name: "Water Yoke",
    deck: "W",
    number: 30,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately before each time you use the __Fruit Utilization__ action space, you can pay 1 <FOOD> to use the effects of the __Irrigation__ action space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
