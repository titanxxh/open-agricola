import { defineOccupationCard } from '../card-source'

export const H153_BasinMaker = defineOccupationCard({
  meta: {
    id: "H153_BasinMaker",
    name: "Basin Maker",
    deck: "H",
    number: 153,
    category: "POINTS_PROVIDER",
    desc: ["For each <PIG> that you turn into <FOOD>, you can place up to 2 of your <WOOD> here. During scoring, if there are at least 1/3/5/7 <WOOD> on this card, you get 2/3/4/5 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
