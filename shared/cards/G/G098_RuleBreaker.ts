import { defineOccupationCard } from '../card-source'

export const G098_RuleBreaker = defineOccupationCard({
  meta: {
    id: "G098_RuleBreaker",
    name: "Rule Breaker",
    deck: "G",
    number: 98,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each scoring category with a maximum of 4 <SCORE> in which you have scored exactly 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
