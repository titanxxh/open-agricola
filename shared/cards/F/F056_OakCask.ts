import { defineMinorCard } from '../card-source'

export const F056_OakCask = defineMinorCard({
  meta: {
    id: "F056_OakCask",
    name: "Oak Cask",
    deck: "F",
    number: 56,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card and in each Field Phase, place 1 <FOOD> from the general supply on it. At any time, you can take all <FOOD> from it. If you do, this card loses its effect."],
    cost: { wood: 1 },
    implemented: false,
  },
})
