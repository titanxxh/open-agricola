import { defineOccupationCard } from '../card-source'

export const G101_TrinketCollector = defineOccupationCard({
  meta: {
    id: "G101_TrinketCollector",
    name: "Trinket Collector",
    deck: "G",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each of your Improvements in play without the <SCORE> symbol."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
