import { defineMinorCard } from '../card-source'

export const G065_Lorelei = defineMinorCard({
  meta: {
    id: "G065_Lorelei",
    name: "Lorelei",
    deck: "G",
    number: 65,
    category: "CROP_PROVIDER",
    desc: ["Each time any player (including you) uses the __Fishing__ accumulation space, you can pay them 1 <FOOD> to get 1 <GRAIN>."],
    cost: { stone: 1 },
    vp: 1,
    implemented: false,
  },
})
