import { defineOccupationCard } from '../card-source'

export const G120_CoalMiner = defineOccupationCard({
  meta: {
    id: "G120_CoalMiner",
    name: "Coal Miner",
    deck: "G",
    number: 120,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you also get 1 <WOOD> and 1 <CLAY>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
