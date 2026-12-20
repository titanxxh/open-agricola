import { defineOccupationCard } from '../card-source'

export const H105_SceneryPainter = defineOccupationCard({
  meta: {
    id: "H105_SceneryPainter",
    name: "Scenery Painter",
    deck: "H",
    number: 105,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <WOOD>. As long as the 3 central Farmyard spaces in the middle row are all unused, at the start of each odd-numbered Round, you get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
