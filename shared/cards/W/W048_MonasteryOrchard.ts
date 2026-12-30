import { defineMinorCard } from '../card-source'

export const W048_MonasteryOrchard = defineMinorCard({
  meta: {
    id: "W048_MonasteryOrchard",
    name: "Monastery Orchard",
    deck: "W",
    number: 48,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Work Phase, if you occupy both the __Fruit Seeds__ and __Irrigation__ action spaces, you can use the effects of the __Fruit Utilization__ action space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
