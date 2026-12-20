import { defineMinorCard } from '../card-source'

export const G006_BarteringShack = defineMinorCard({
  meta: {
    id: "G006_BarteringShack",
    name: "Bartering Shack",
    deck: "G",
    number: 6,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately exchange 1 <SHEEP>/<PIG>/<CATTLE> for 2/3/4 Building Resources of your choice."],
    cost: {},
    prerequisite: "1 Animal",
    passing: true,
    implemented: false,
  },
})
