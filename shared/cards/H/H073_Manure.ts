import { defineMinorCard } from '../card-source'

export const H073_Manure = defineMinorCard({
  meta: {
    id: "H073_Manure",
    name: "Manure",
    deck: "H",
    number: 73,
    category: "CROP_PROVIDER",
    desc: ["You can play the Field Phase of the Harvest even at the end of each Round that does not end with a Harvest."],
    cost: {},
    prerequisite: "2 Animals",
    implemented: false,
  },
})
