import { defineMinorCard } from '../card-source'

export const G046_BeanHole = defineMinorCard({
  meta: {
    id: "G046_BeanHole",
    name: "Bean Hole",
    deck: "G",
    number: 46,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<VEGETABLE> <ARROW> 5 <FOOD>*",
      "*Place the <FOOD> on the next Round space. At the start of that Round, you get the <FOOD>.",
    ],
    cost: { stone: 1 },
    vp: 1,
    isCookery: true,
    implemented: false,
  },
})
