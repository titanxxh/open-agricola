import { defineMinorCard } from '../card-source'

export const G007_BarkBreads = defineMinorCard({
  meta: {
    id: "G007_BarkBreads",
    name: "Bark Breads",
    deck: "G",
    number: 7,
    category: "FOOD_PROVIDER",
    desc: ["You immediately get 2 <FOOD>. Also, you can immediately exchange up to 2 <WOOD> for 1 <FOOD> each."],
    cost: { wood: 1 },
    passing: true,
    implemented: false,
  },
})
