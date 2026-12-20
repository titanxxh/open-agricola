import { defineOccupationCard } from '../card-source'

export const F103_SailboatConstructor = defineOccupationCard({
  meta: {
    id: "F103_SailboatConstructor",
    name: "Sailboat Constructor",
    deck: "F",
    number: 103,
    category: "GOODS_PROVIDER",
    desc: [
      "Place 4 stacks on this card: 3 <WOOD>, 3 <CLAY>, 2 <STONE>, 1 <GRAIN> & <VEGETABLE>",
      "In each Field Phase, you can buy stacks paying 2/3/4/5 <FOOD> for the 1st/2nd/3rd/4th one you buy.",
    ],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
