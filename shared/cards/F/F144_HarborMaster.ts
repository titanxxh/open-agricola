import { defineOccupationCard } from '../card-source'

export const F144_HarborMaster = defineOccupationCard({
  meta: {
    id: "F144_HarborMaster",
    name: "Harbor Master",
    deck: "F",
    number: 144,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you also get 1 <REED>. Each time another player uses it, you get 1 <REED> and 1 <FOOD>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
