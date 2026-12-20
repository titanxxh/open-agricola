import { defineMinorCard } from '../card-source'

export const H055_Slaughterhouse = defineMinorCard({
  meta: {
    id: "H055_Slaughterhouse",
    name: "Slaughterhouse",
    deck: "H",
    number: 55,
    category: "FOOD_PROVIDER",
    desc: ["Each time another player turns Animals into <FOOD>, you get exactly 1 <FOOD>. In the Feeding Phase of each Harvest, you are the last player to take a Turn."],
    cost: { clay: 1, stone: 2 },
    vp: 2,
    implemented: false,
  },
})
