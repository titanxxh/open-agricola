import { defineMinorCard } from '../card-source'

export const H069_ForestFruitBooth = defineMinorCard({
  meta: {
    id: "H069_ForestFruitBooth",
    name: "Forest Fruit Booth",
    deck: "H",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["Each time you take at least 4/5/6/7 <WOOD> from an accumulation space, you can also buy 1 <VEGETABLE> for 4/3/2/1 <FOOD>."],
    cost: { wood: 1 },
    implemented: false,
  },
})
