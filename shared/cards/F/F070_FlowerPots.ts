import { defineMinorCard } from '../card-source'

export const F070_FlowerPots = defineMinorCard({
  meta: {
    id: "F070_FlowerPots",
    name: "Flower Pots",
    deck: "F",
    number: 70,
    category: "CROP_PROVIDER",
    desc: ["If you play this card in Round 6 or before, place 1 <VEGETABLE> on the space for Round 8. At the start of that Round, you get the <VEGETABLE>."],
    cost: { clay: 1 },
    vp: 1,
    implemented: false,
  },
})
