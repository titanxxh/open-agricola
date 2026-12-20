import { defineOccupationCard } from '../card-source'

export const G119_TimberWorker = defineOccupationCard({
  meta: {
    id: "G119_TimberWorker",
    name: "Timber Worker",
    deck: "G",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately after each time you use an action space, you can place 1 <FOOD> from your supply on that space to get 1 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
