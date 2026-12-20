import { defineOccupationCard } from '../card-source'

export const H112_Returnee = defineOccupationCard({
  meta: {
    id: "H112_Returnee",
    name: "Returnee",
    deck: "H",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["At the end of each Work Phase, place 1 <GRAIN> on the last action space you used. You only get it if you use that space again next Round. Otherwise, discard it."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
