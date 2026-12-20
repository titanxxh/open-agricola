import { defineOccupationCard } from '../card-source'

export const F101_AwardWinner = defineOccupationCard({
  meta: {
    id: "F101_AwardWinner",
    name: "Award Winner",
    deck: "F",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["Once per Round, when you build a Major or Minor Improvement, you can buy 1 <SCORE> by paying 1 additional Building Resource of those paid."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
