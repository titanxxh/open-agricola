import { defineOccupationCard } from '../card-source'

export const G137_Bowyer = defineOccupationCard({
  meta: {
    id: "G137_Bowyer",
    name: "Bowyer",
    deck: "G",
    number: 137,
    category: "GOODS_PROVIDER",
    desc: ["Each time another player takes <SHEEP>/<PIG>/<CATTLE> from an Animal accumulation space, you get 1 <FOOD>/<WOOD>/<STONE>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
