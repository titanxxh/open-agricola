import { defineOccupationCard } from '../card-source'

export const H102_GameDesigner = defineOccupationCard({
  meta: {
    id: "H102_GameDesigner",
    name: "Game Designer",
    deck: "H",
    number: 102,
    category: "GOODS_PROVIDER",
    desc: ["At any time, you can exchange a set of 4 different Building Resources for 1 <FOOD>, 1 <VEGETABLE>, and 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
