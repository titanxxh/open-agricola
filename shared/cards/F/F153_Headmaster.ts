import { defineOccupationCard } from '../card-source'

export const F153_Headmaster = defineOccupationCard({
  meta: {
    id: "F153_Headmaster",
    name: "Headmaster",
    deck: "F",
    number: 153,
    category: "POINTS_PROVIDER",
    desc: ["Each time another player plays an Occupation, place 1 <FOOD> here. You can use that <FOOD> to pay Occupation costs. During scoring, you get 1 <SCORE> for every 4 <FOOD> here."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
