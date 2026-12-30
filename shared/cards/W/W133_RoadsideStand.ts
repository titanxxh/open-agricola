import { defineMinorCard } from '../card-source'

export const W133_RoadsideStand = defineMinorCard({
  meta: {
    id: "W133_RoadsideStand",
    name: "Roadside Stand",
    deck: "W",
    number: 133,
    category: "GOODS_PROVIDER",
    desc: ["Each time you take a __Bake Bread__ action, you can use this card to exchange exactly 1 <GRAIN> or 1 <VEGETABLE> for 1 <CIDER>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
