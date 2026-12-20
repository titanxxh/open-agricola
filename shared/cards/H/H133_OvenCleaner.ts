import { defineOccupationCard } from '../card-source'

export const H133_OvenCleaner = defineOccupationCard({
  meta: {
    id: "H133_OvenCleaner",
    name: "Oven Cleaner",
    deck: "H",
    number: 133,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, each player scores 2 <SCORE> for each of their Ovens. Each time after another player bakes Bread with an Oven, you get 1 of that <FOOD>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
