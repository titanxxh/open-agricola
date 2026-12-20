import { defineOccupationCard } from '../card-source'

export const G143_EldersDaughter = defineOccupationCard({
  meta: {
    id: "G143_EldersDaughter",
    name: "Elder's Daughter",
    deck: "G",
    number: 143,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <CLAY>. During scoring, each player with the most Major Improvements gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
