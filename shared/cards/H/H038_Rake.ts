import { defineMinorCard } from '../card-source'

export const H038_Rake = defineMinorCard({
  meta: {
    id: "H038_Rake",
    name: "Rake",
    deck: "H",
    number: 38,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you have at least 5 Field tiles, you get 2 <SCORE>. If you have a card in play that provides Field tiles, you need at least 6 Field tiles for this."],
    cost: { wood: 1 },
    extraVp: true,
    implemented: false,
  },
})
