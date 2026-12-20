import { defineOccupationCard } from '../card-source'

export const H168_Smallholder = defineOccupationCard({
  meta: {
    id: "H168_Smallholder",
    name: "Smallholder",
    deck: "H",
    number: 168,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get a loan of 1 <SHEEP>, 1 <PIG>, and 1 <CATTLE>. You can return these Animals before scoring or score 1 negative <SCORE> for each that you do not return."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
