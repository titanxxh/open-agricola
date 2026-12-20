import { defineMinorCard } from '../card-source'

export const H064_WaterMill = defineMinorCard({
  meta: {
    id: "H064_WaterMill",
    name: "Water Mill",
    deck: "H",
    number: 64,
    category: "FOOD_PROVIDER",
    desc: ["After the Field Phase of each Harvest, each player can use this card to turn exactly 1 <GRAIN> into 3 <FOOD>. Each player who does must give you 1 of the <FOOD>."],
    cost: { wood: 1, clay: 1, stone: 1, reed: 1 },
    vp: 3,
    prerequisite: "At most 3 Occupations",
    occupationPrerequisites: { max: 3 },
    implemented: false,
  },
})
