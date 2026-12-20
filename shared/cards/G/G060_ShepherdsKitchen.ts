import { defineMinorCard } from '../card-source'

export const G060_ShepherdsKitchen = defineMinorCard({
  meta: {
    id: "G060_ShepherdsKitchen",
    name: "Shepherd’s Kitchen",
    deck: "G",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<SHEEP> <ARROW> 2 <FOOD>",
    ],
    cost: { clay: 1 },
    vp: 1,
    prerequisite: "1 Sheep",
    isCookery: true,
    implemented: false,
  },
})
