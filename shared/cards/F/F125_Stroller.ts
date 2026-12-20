import { defineOccupationCard } from '../card-source'

export const F125_Stroller = defineOccupationCard({
  meta: {
    id: "F125_Stroller",
    name: "Stroller",
    deck: "F",
    number: 125,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Pile 6 Building Resources of your choice on this card, in any order, including at least 1 of each type. At the start of the Field Phase of each Harvest, you get the top Good."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
