import { defineMinorCard } from '../card-source'

export const W102_FruitCores = defineMinorCard({
  meta: {
    id: "W102_FruitCores",
    name: "Fruit Cores",
    deck: "W",
    number: 102,
    category: "FOOD_PROVIDER",
    desc: ["For each <FRUIT> that you turn into <CIDER>, you also get 1 <FOOD>."],
    cost: { fruit: 1 },
    vp: 1,
    requiresIrrigation: true,
    implemented: false,
  },
})
