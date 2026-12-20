import { defineOccupationCard } from '../card-source'

export const F145_Miser = defineOccupationCard({
  meta: {
    id: "F145_Miser",
    name: "Miser",
    deck: "F",
    number: 145,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use an action space to build exactly 1 <WOOD>/<CLAY>/<STONE> Room, you can pay 1 <WOOD>/<CLAY>/<STONE> and 1 <REED> less."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
