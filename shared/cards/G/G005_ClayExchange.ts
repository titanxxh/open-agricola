import { defineMinorCard } from '../card-source'

export const G005_ClayExchange = defineMinorCard({
  meta: {
    id: "G005_ClayExchange",
    name: "Clay Exchange",
    deck: "G",
    number: 5,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 3 <CLAY>. (Effectively, you are exchanging 1 <REED> or <STONE> for 3 <CLAY>.)"],
    altCosts: [{ reed: 1 }, { stone: 1 }],
    passing: true,
    implemented: false,
  },
})
