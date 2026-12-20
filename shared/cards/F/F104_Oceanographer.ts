import { defineOccupationCard } from '../card-source'

export const F104_Oceanographer = defineOccupationCard({
  meta: {
    id: "F104_Oceanographer",
    name: "Oceanographer",
    deck: "F",
    number: 104,
    category: "GOODS_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <VEGETABLE>, 1 <STONE>, 1 <GRAIN>, 1 <CLAY>, and 1 <WOOD> on this card. Each time you plow exactly 1 <FIELD>, you can also take the top Good from the pile."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
