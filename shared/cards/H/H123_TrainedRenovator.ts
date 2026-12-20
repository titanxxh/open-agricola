import { defineOccupationCard } from '../card-source'

export const H123_TrainedRenovator = defineOccupationCard({
  meta: {
    id: "H123_TrainedRenovator",
    name: "Trained Renovator",
    deck: "H",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Renovating to <CLAY> costs you 2 <CLAY> less. Renovating to <STONE> costs you 2 <STONE> less."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
