import { defineOccupationCard } from '../card-source'

export const H136_VillageElder = defineOccupationCard({
  meta: {
    id: "H136_VillageElder",
    name: "Village Elder",
    deck: "H",
    number: 136,
    category: "POINTS_PROVIDER",
    desc: ["If there are still 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with the most Improvements in play gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
