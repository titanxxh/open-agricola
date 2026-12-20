import { defineMinorCard } from '../card-source'

export const G058_RiverMill = defineMinorCard({
  meta: {
    id: "G058_RiverMill",
    name: "River Mill",
    deck: "G",
    number: 58,
    category: "FOOD_PROVIDER",
    desc: ["Each Harvest, each player can use this card to turn exactly 1 <GRAIN> into 4 <FOOD>, placing the <GRAIN> here. During scoring, you get 1 <SCORE> for every 2 <GRAIN> on this card."],
    cost: { wood: 1, clay: 2, reed: 1, stone: 2 },
    vp: 2,
    extraVp: true,
    implemented: false,
  },
})
