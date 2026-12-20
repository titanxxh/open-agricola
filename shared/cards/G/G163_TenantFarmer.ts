import { defineOccupationCard } from '../card-source'

export const G163_TenantFarmer = defineOccupationCard({
  meta: {
    id: "G163_TenantFarmer",
    name: "Tenant Farmer",
    deck: "G",
    number: 163,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of each Round, if no other player has less <FOOD> than you, you get 1 <WOOD>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
