import { defineOccupationCard } from '../card-source'

export const F128_GrainLover = defineOccupationCard({
  meta: {
    id: "F128_GrainLover",
    name: "Grain Lover",
    deck: "F",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["If there are 7 complete Rounds left to play, you can immediately plow 1 <FIELD> and sow <GRAIN> in it. During scoring, each player with the most <GRAIN> gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
