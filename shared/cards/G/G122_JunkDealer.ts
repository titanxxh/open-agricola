import { defineOccupationCard } from '../card-source'

export const G122_JunkDealer = defineOccupationCard({
  meta: {
    id: "G122_JunkDealer",
    name: "Junk Dealer",
    deck: "G",
    number: 122,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <FOOD>/Animal accumulation space, you also get 1 <CLAY>/<REED>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
