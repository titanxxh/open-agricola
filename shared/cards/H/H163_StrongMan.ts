import { defineOccupationCard } from '../card-source'

export const H163_StrongMan = defineOccupationCard({
  meta: {
    id: "H163_StrongMan",
    name: "Strong Man",
    deck: "H",
    number: 163,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Traveling Players__ accumulation space, you can spend 0/1/2 <FOOD> from that space to buy 1/2/4 different Building Resources."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
