import { defineMinorCard } from '../card-source'

export const F024_KitchenTable = defineMinorCard({
  meta: {
    id: "F024_KitchenTable",
    name: "Kitchen Table",
    deck: "F",
    number: 24,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you decline a __Bake Bread__ action, you can move 1 <FOOD> from your supply to this card. At any time, return 1 such <FOOD> to your supply to take a __Bake Bread__ action."],
    cost: {},
    implemented: false,
  },
})
