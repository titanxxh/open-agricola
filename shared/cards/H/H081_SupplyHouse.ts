import { defineMinorCard } from '../card-source'

export const H081_SupplyHouse = defineMinorCard({
  meta: {
    id: "H081_SupplyHouse",
    name: "Supply House",
    deck: "H",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Before the start of each Round, if you have 0-1/2-3/4-5/6+ <FOOD> in your supply, you get 1 <WOOD>/<CLAY>/<REED>/<STONE>."],
    cost: { wood: 5 },
    vp: 1,
    implemented: false,
  },
})
