import { defineMinorCard } from '../card-source'

export const W027_FruitBread = defineMinorCard({
  meta: {
    id: "W027_FruitBread",
    name: "Fruit Bread",
    deck: "W",
    number: 27,
    category: "POINTS_PROVIDER",
    desc: ["Each time you bake at least 1 <GRAIN>, you can also use this card to turn exactly 1 <FRUIT> into 1 <FOOD> and 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "Fireplace or Cooking Hearth",
    requiresIrrigation: true,
    implemented: false,
  },
})
