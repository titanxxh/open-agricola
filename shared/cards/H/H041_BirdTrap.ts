import { defineMinorCard } from '../card-source'

export const H041_BirdTrap = defineMinorCard({
  meta: {
    id: "H041_BirdTrap",
    name: "Bird Trap",
    deck: "H",
    number: 41,
    category: "GOODS_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you get 1 <FOOD> and you can harvest 1 additional Good from exactly 1 <FIELD> of your choice."],
    cost: { wood: 1 },
    prerequisite: "1 Grain Field",
    implemented: false,
  },
})
