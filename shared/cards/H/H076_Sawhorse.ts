import { defineMinorCard } from '../card-source'

export const H076_Sawhorse = defineMinorCard({
  meta: {
    id: "H076_Sawhorse",
    name: "Sawhorse",
    deck: "H",
    number: 76,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["The next <STABLE> that you build and the 3rd, 6th, 9th, 12th, and 15th <FENCE> that you place in your Farmyard do not cost you <WOOD>."],
    cost: { wood: 2 },
    implemented: false,
  },
})
