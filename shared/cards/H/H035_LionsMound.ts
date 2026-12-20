import { defineMinorCard } from '../card-source'

export const H035_LionsMound = defineMinorCard({
  meta: {
    id: "H035_LionsMound",
    name: "Lion's Mound",
    deck: "H",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ["At the end of each Work Phase, if no other player occupies an action space card with a lower Round number than you do, you get 1 <SCORE>. (*with 1/2/3/4/5/6 players)"],
    cost: { clay: 5 },
    vp: 1,
    extraVp: true,
    prerequisite: "Play in Round 13/11/9/7/5/4 or later*",
    implemented: false,
  },
})
