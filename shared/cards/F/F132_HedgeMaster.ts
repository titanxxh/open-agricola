import { defineOccupationCard } from '../card-source'

export const F132_HedgeMaster = defineOccupationCard({
  meta: {
    id: "F132_HedgeMaster",
    name: "Hedge Master",
    deck: "F",
    number: 132,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you can immediately take a __Build Fences__ action. Each time you build 1 or more <FENCE>, you get 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
