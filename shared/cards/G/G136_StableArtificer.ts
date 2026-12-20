import { defineOccupationCard } from '../card-source'

export const G136_StableArtificer = defineOccupationCard({
  meta: {
    id: "G136_StableArtificer",
    name: "Stable Artificer",
    deck: "G",
    number: 136,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with 4 <STABLE> on their Farm gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
