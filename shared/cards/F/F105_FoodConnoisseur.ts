import { defineOccupationCard } from '../card-source'

export const F105_FoodConnoisseur = defineOccupationCard({
  meta: {
    id: "F105_FoodConnoisseur",
    name: "Food Connoisseur",
    deck: "F",
    number: 105,
    category: "GOODS_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <CLAY>, 1 <VEGETABLE>, 1 <STONE>, 1 <GRAIN>, 1 <WOOD>, and 1 <REED> on this card. Each time you use the __Day Laborer__, __Fishing__, or __Traveling Players__ action space, you also get the top Good from the pile."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
