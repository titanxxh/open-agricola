import { defineMinorCard } from '../card-source'

export const H080_WoodenCrane = defineMinorCard({
  meta: {
    id: "H080_WoodenCrane",
    name: "Wooden Crane",
    deck: "H",
    number: 80,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you get 1 additional <STONE>. If you pay 1 <FOOD>, you get 2 additional <STONE> instead of 1."],
    cost: { wood: 3 },
    vp: 1,
    implemented: false,
  },
})
