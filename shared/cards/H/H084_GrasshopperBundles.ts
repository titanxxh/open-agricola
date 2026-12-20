import { defineMinorCard } from '../card-source'

export const H084_GrasshopperBundles = defineMinorCard({
  meta: {
    id: "H084_GrasshopperBundles",
    name: "Grasshopper Bundles",
    deck: "H",
    number: 84,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Your <SHEEP>/<PIG>/<CATTLE> breed at the end of each Round without a Harvest if you have 0-3/4-7/8+ <GRAIN> in your <FIELD> at that time."],
    cost: {},
    prerequisite: "2 Pastures",
    implemented: false,
  },
})
