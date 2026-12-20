import { defineMinorCard } from '../card-source'

export const G073_Market = defineMinorCard({
  meta: {
    id: "G073_Market",
    name: "Market",
    deck: "G",
    number: 73,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <GRAIN>, 1 <VEGETABLE>, and 2 <FOOD>."],
    cost: { wood: 2, clay: 2 },
    implemented: false,
  },
})
