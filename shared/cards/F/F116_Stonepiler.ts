import { defineOccupationCard } from '../card-source'

export const F116_Stonepiler = defineOccupationCard({
  meta: {
    id: "F116_Stonepiler",
    name: "Stonepiler",
    deck: "F",
    number: 116,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you build <FENCE> or <STABLE>, you can pay some or all of the cost in <STONE> with each <STONE> being worth 2 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
