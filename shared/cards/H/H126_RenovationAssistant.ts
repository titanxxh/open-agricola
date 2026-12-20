import { defineOccupationCard } from '../card-source'

export const H126_RenovationAssistant = defineOccupationCard({
  meta: {
    id: "H126_RenovationAssistant",
    name: "Renovation Assistant",
    deck: "H",
    number: 126,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you can also buy 2 <CLAY>, 2 <REED>, and 2 <STONE> for a total cost of 2 <FOOD> plus 1 <FOOD> for each remaining Harvest."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
