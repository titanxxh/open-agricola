import { defineOccupationCard } from '../card-source'

export const H104_KitchenMaid = defineOccupationCard({
  meta: {
    id: "H104_KitchenMaid",
    name: "Kitchen Maid",
    deck: "H",
    number: 104,
    category: "GOODS_PROVIDER",
    desc: ["Once you have a Cooking Hearth, alternate placing 1 <GRAIN> and 1 <FOOD> on each remaining even-numbered Round space. At the start of these Rounds, you get the Good."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
