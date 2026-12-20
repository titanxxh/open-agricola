import { defineOccupationCard } from '../card-source'

export const F133_Minimalist = defineOccupationCard({
  meta: {
    id: "F133_Minimalist",
    name: "Minimalist",
    deck: "F",
    number: 133,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have exactly 0/1/2/3 (Major and/or Minor) Improvements in front of you, you get 9/6/4/2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
