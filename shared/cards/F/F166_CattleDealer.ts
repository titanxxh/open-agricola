import { defineOccupationCard } from '../card-source'

export const F166_CattleDealer = defineOccupationCard({
  meta: {
    id: "F166_CattleDealer",
    name: "Cattle Dealer",
    deck: "F",
    number: 166,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you <FENCE> a new Pasture covering at least 3 Farmyard spaces, you can pay 1 <REED> to get 2 <CATTLE>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
