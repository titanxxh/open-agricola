import { defineOccupationCard } from '../card-source'

export const H138_FieldWorker = defineOccupationCard({
  meta: {
    id: "H138_FieldWorker",
    name: "Field Worker",
    deck: "H",
    number: 138,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <WOOD>. Each time another player sows in one or more <FIELD>, you get 1 <FOOD>. In a 3-player game, you get 1 <GRAIN> instead."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
