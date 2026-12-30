import { defineMinorCard } from '../card-source'

export const W106_HandPress = defineMinorCard({
  meta: {
    id: "W106_HandPress",
    name: "Hand Press",
    deck: "W",
    number: 106,
    category: "GOODS_PROVIDER",
    desc: ["For each <FRUIT> that you turn into <FOOD>, you can turn exactly 1 additional <FRUIT> into 1 <CIDER>."],
    cost: {},
    requiresIrrigation: true,
    implemented: false,
  },
})
