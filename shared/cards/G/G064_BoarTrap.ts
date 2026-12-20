import { defineMinorCard } from '../card-source'

export const G064_BoarTrap = defineMinorCard({
  meta: {
    id: "G064_BoarTrap",
    name: "Boar Trap",
    deck: "G",
    number: 64,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Grain Seeds__ action space, you also get 1 <PIG>."],
    cost: { wood: 2 },
    implemented: false,
  },
})
