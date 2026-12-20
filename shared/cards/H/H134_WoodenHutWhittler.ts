import { defineOccupationCard } from '../card-source'

export const H134_WoodenHutWhittler = defineOccupationCard({
  meta: {
    id: "H134_WoodenHutWhittler",
    name: "Wooden Hut Whittler",
    deck: "H",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <WOOD>. During scoring, you get 1 <SCORE> for each Room in your Wooden House."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
