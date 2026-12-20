import { defineMinorCard } from '../card-source'

export const G032_LargeFlock = defineMinorCard({
  meta: {
    id: "G032_LargeFlock",
    name: "Large Flock",
    deck: "G",
    number: 32,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <SCORE> for each complete Harvest left to play."],
    cost: { reed: 1 },
    extraVp: true,
    prerequisite: "4 Sheep",
    implemented: false,
  },
})
