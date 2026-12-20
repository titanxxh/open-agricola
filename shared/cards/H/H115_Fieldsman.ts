import { defineOccupationCard } from '../card-source'

export const H115_Fieldsman = defineOccupationCard({
  meta: {
    id: "H115_Fieldsman",
    name: "Fieldsman",
    deck: "H",
    number: 115,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow in exactly 1 or 2 <FIELD>, place 2 or 1 additional Goods of the respective type in each newly planted <FIELD>, respectively."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
