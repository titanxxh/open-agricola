import { defineOccupationCard } from '../card-source'

export const G116_VineyardLabor = defineOccupationCard({
  meta: {
    id: "G116_VineyardLabor",
    name: "Vineyard Labor",
    deck: "G",
    number: 116,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time before you take a __Sow__ action, you get 1 <WOOD> and 1 <FOOD>. You can sow and harvest <WOOD> and <FOOD> as if they were <GRAIN>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
