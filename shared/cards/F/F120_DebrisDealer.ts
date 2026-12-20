import { defineOccupationCard } from '../card-source'

export const F120_DebrisDealer = defineOccupationCard({
  meta: {
    id: "F120_DebrisDealer",
    name: "Debris Dealer",
    deck: "F",
    number: 120,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["After you renovate your Clay House, you get 2 <CLAY>. Once you live in a <CLAY> or Stone House, each time another player renovates their Wooden/Clay House, you get 2 <WOOD>/<CLAY>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
