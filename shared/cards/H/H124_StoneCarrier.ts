import { defineOccupationCard } from '../card-source'

export const H124_StoneCarrier = defineOccupationCard({
  meta: {
    id: "H124_StoneCarrier",
    name: "Stone Carrier",
    deck: "H",
    number: 124,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately, and each time you use a <STONE> accumulation space, you get 1 additional <STONE>. On the __Resource Market__ action space (with 3+ players), you can buy 1 additional <STONE> for 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
