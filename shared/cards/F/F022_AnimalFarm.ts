import { defineMinorCard } from '../card-source'

export const F022_AnimalFarm = defineMinorCard({
  meta: {
    id: "F022_AnimalFarm",
    name: "Animal Farm",
    deck: "F",
    number: 22,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, you can return 1 of your Animals to the general supply to place a Person from your supply."],
    cost: { wood: 1 },
    prerequisite: "2 Animal types",
    implemented: false,
  },
})
