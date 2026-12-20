import { defineOccupationCard } from '../card-source'

export const F121_TileMaker = defineOccupationCard({
  meta: {
    id: "F121_TileMaker",
    name: "Tile Maker",
    deck: "F",
    number: 121,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <CLAY>. During scoring, each player who then lives in a Clay House gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
