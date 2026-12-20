import { defineMinorCard } from '../card-source'

export const G036_ClayWorkersShop = defineMinorCard({
  meta: {
    id: "G036_ClayWorkersShop",
    name: "Clay Worker's Shop",
    deck: "G",
    number: 36,
    category: "POINTS_PROVIDER",
    desc: [
      "Harvest:",
      "1 <WOOD> & <CLAY> <ARROW-1X> 4 <FOOD>",
      "Scoring:",
      "2/4/5 <WOOD> & <CLAY> <ARROW-1X> 1/2/3 <SCORE>",
    ],
    cost: { wood: 1, clay: 1, stone: 2 },
    vp: 1,
    extraVp: true,
    implemented: false,
  },
})
