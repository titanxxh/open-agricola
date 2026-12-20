import { defineMinorCard } from '../card-source'

export const G023_Woodwork = defineMinorCard({
  meta: {
    id: "G023_Woodwork",
    name: "Woodwork",
    deck: "G",
    number: 23,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Build Fences__ action on an action space, you can also take the __Build Stables__ action, and vice versa. You can take these actions in any order."],
    cost: { wood: 1 },
    implemented: false,
  },
})
