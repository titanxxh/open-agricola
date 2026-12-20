import { defineOccupationCard } from '../card-source'

export const G146_Banker = defineOccupationCard({
  meta: {
    id: "G146_Banker",
    name: "Banker",
    deck: "G",
    number: 146,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately mark an action space with an Arrow token. At the start of each Round, move the token to an adjacent space. A marked accumulation space provides 1 additional Good of its type."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
