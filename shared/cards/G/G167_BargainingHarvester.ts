import { defineOccupationCard } from '../card-source'

export const G167_BargainingHarvester = defineOccupationCard({
  meta: {
    id: "G167_BargainingHarvester",
    name: "Bargaining Harvester",
    deck: "G",
    number: 167,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you harvest exactly 1/2/3 Goods, you get 1 <FOOD>/<SHEEP>/<PIG>. Each time you harvest at least 4 Goods, you get 1 Animal of your choice."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
