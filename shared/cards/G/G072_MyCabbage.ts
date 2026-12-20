import { defineMinorCard } from '../card-source'

export const G072_MyCabbage = defineMinorCard({
  meta: {
    id: "G072_MyCabbage",
    name: "My Cabbage",
    deck: "G",
    number: 72,
    category: "CROP_PROVIDER",
    desc: ["Place 1 <VEGETABLE> on each of the next 2 Round spaces. At the start of these Rounds, you get the <VEGETABLE>."],
    cost: { clay: 1 },
    vp: 1,
    prerequisite: "Pottery Major Improvement",
    implemented: false,
  },
})
