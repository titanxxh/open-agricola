import { defineMinorCard } from '../card-source'

export const F068_VegetableScoop = defineMinorCard({
  meta: {
    id: "F068_VegetableScoop",
    name: "Vegetable Scoop",
    deck: "F",
    number: 68,
    category: "CROP_PROVIDER",
    desc: ["Each time you use the __Vegetable Seeds__ action space, you get 1 additional <VEGETABLE>."],
    cost: { wood: 2 },
    implemented: false,
  },
})
