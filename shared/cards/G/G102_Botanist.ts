import { defineOccupationCard } from '../card-source'

export const G102_Botanist = defineOccupationCard({
  meta: {
    id: "G102_Botanist",
    name: "Botanist",
    deck: "G",
    number: 102,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you also get 1 <FOOD> and your choice of 1 <GRAIN> or 1 <VEGETABLE>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
