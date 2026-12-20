import { defineOccupationCard } from '../card-source'

export const G126_Contractor = defineOccupationCard({
  meta: {
    id: "G126_Contractor",
    name: "Contractor",
    deck: "G",
    number: 126,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you build a Room, renovate your House, or build a Major Improvement, you can replace up to 1 Building Resource of your choice with 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
