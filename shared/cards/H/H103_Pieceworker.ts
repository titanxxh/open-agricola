import { defineOccupationCard } from '../card-source'

export const H103_Pieceworker = defineOccupationCard({
  meta: {
    id: "H103_Pieceworker",
    name: "Pieceworker",
    deck: "H",
    number: 103,
    category: "GOODS_PROVIDER",
    desc: ["Each time you get Building Resources or Crops from an action space, you can buy an additional Good of each obtained type for 1 <FOOD> each. <VEGETABLE> costs 2 <FOOD> instead."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
