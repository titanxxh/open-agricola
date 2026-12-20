import { defineOccupationCard } from '../card-source'

export const G162_WholesaleAgent = defineOccupationCard({
  meta: {
    id: "G162_WholesaleAgent",
    name: "Wholesale Agent",
    deck: "G",
    number: 162,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 2 <WOOD>, 2 <CLAY>, 2 <STONE>, and 2 <REED> on this card. Once you have at least 9 <WOOD>/7 <CLAY>/5 <STONE>/3 <REED> in your supply, you get the respective Goods from this card."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
