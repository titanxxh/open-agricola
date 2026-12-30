import { defineMinorCard } from '../card-source'

export const W119_FarmhandBunks = defineMinorCard({
  meta: {
    id: "W119_FarmhandBunks",
    name: "Farmhand Bunks",
    deck: "W",
    number: 119,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use a Mill action space, you can discard 1 Occupation from your hand to immediately get 1 Building Resource of your choice and 1 <CIDER>."],
    cost: { food: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
