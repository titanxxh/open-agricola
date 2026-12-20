import { defineOccupationCard } from '../card-source'

export const H132_YeomanFarmer = defineOccupationCard({
  meta: {
    id: "H132_YeomanFarmer",
    name: "Yeoman Farmer",
    deck: "H",
    number: 132,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you only get negative <SCORE> for unused Farmyard spaces and Begging tokens."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
