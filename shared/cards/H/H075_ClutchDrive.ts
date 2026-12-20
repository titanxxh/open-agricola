import { defineMinorCard } from '../card-source'

export const H075_ClutchDrive = defineMinorCard({
  meta: {
    id: "H075_ClutchDrive",
    name: "Clutch Drive",
    deck: "H",
    number: 75,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time after you use the action space card on the Round space whose number is equal to the total of <WOOD> in your supply, you get 1 <WOOD>."],
    cost: { clay: 1 },
    implemented: false,
  },
})
