import { defineMinorCard } from '../card-source'

export const F037_BarberShop = defineMinorCard({
  meta: {
    id: "F037_BarberShop",
    name: "Barber Shop",
    deck: "F",
    number: 37,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <SCORE> for each remaining Harvest."],
    cost: { wood: 3, reed: 1 },
    extraVp: true,
    implemented: false,
  },
})
