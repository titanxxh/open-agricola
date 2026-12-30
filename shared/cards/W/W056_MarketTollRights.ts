import { defineMinorCard } from '../card-source'

export const W056_MarketTollRights = defineMinorCard({
  meta: {
    id: "W056_MarketTollRights",
    name: "Market Toll Rights",
    deck: "W",
    number: 56,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have 1/2/3+ Mills that are next to 4 Canals each, you get 1/3/5 <SCORE>."],
    cost: { wood: 1, clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
