import { defineMinorCard } from '../card-source'

export const G026_FruitTart = defineMinorCard({
  meta: {
    id: "G026_FruitTart",
    name: "Fruit Tart",
    deck: "G",
    number: 26,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Grain Seeds__ or __Vegetable Seeds__ action space, you can also take a __Bake Bread__ action."],
    cost: { food: 1 },
    vp: 1,
    prerequisite: "Any Oven",
    implemented: false,
  },
})
